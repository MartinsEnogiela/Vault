import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  readJsonFile,
  updateJsonFile,
  verifyDriveFile,
} from '@/lib/google-drive/files';

type Card = {
  id: string;
  front: string;
  back: string;
  explanation: string | null;
  position: number;
  metadata: Record<string, unknown>;
};

type DeckPayload = {
  schemaVersion: 1;
  resourceId: string;
  cards: Card[];
};

type CardRow = {
  id: string;
  resource_id: string;
  position: number;
  created_at: string;
  updated_at: string;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validCard(value: unknown): value is Card {
  if (!isObject(value)) return false;

  return (
    typeof value.id === 'string' &&
    typeof value.front === 'string' &&
    value.front.trim().length > 0 &&
    typeof value.back === 'string' &&
    value.back.trim().length > 0 &&
    (value.explanation === null || typeof value.explanation === 'string') &&
    Number.isInteger(value.position) &&
    (value.position as number) >= 0 &&
    isObject(value.metadata)
  );
}

async function markStorageFailed(
  admin: ReturnType<typeof createAdminClient>,
  resourceId: string
) {
  const { error } = await admin
    .from('vault_resource_storage_locations')
    .update({
      status: 'failed',
      updated_at: new Date().toISOString(),
    })
    .eq('resource_id', resourceId)
    .eq('storage_role', 'primary');

  if (error) {
    throw new Error('Could not mark resource storage as failed.');
  }
}

async function handleMutation(
  request: Request,
  context: { params: Promise<{ id: string }> },
  operation: (
    supabase: Awaited<ReturnType<typeof createClient>>,
    admin: ReturnType<typeof createAdminClient>,
    userId: string,
    resourceId: string,
    payload: DeckPayload,
    rows: CardRow[],
    fileId: string
  ) => Promise<Response>
) {
  const origin = request.headers.get('origin');

  if (!origin || origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  }

  const { id: resourceId } = await context.params;

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(resourceId)) {
    return NextResponse.json({ error: 'Invalid resource ID.' }, { status: 400 });
  }

  const { data: resource, error: resourceError } = await supabase
    .from('vault_learning_resources')
    .select('id,ownership_type,owner_id,resource_type')
    .eq('id', resourceId)
    .eq('resource_type', 'flashcard_deck')
    .maybeSingle();

  if (resourceError || !resource) {
    return NextResponse.json({ error: 'Deck not found or access denied.' }, { status: 404 });
  }

  if (resource.ownership_type !== 'personal' || resource.owner_id !== user.id) {
    return NextResponse.json({ error: 'Only personal deck owners can modify this deck.' }, { status: 403 });
  }

  const admin = createAdminClient();
  const lockToken = randomUUID();

  const { data: acquired, error: lockError } = await admin.rpc(
    'acquire_resource_mutation_lock',
    {
      p_resource_id: resourceId,
      p_lock_token: lockToken,
    }
  );

  if (lockError || acquired !== true) {
    return NextResponse.json({
      error: 'This deck is being updated elsewhere. Please try again shortly.',
    }, { status: 409 });
  }

  try {
    const { data: storage, error: storageError } = await admin
      .from('vault_resource_storage_locations')
      .select('connection_user_id,drive_file_id,status')
      .eq('resource_id', resourceId)
      .eq('storage_role', 'primary')
      .maybeSingle();

    if (
      storageError ||
      !storage ||
      storage.status !== 'ready' ||
      storage.connection_user_id !== user.id
    ) {
      return NextResponse.json({
        error: 'Deck storage is unavailable. Please reconnect Google Drive.',
      }, { status: 409 });
    }

    const { data: connection, error: connectionError } = await admin
      .from('vault_google_drive_connections')
      .select('vault_folder_id,status')
      .eq('user_id', user.id)
      .maybeSingle();

    if (
      connectionError ||
      !connection ||
      connection.status !== 'connected' ||
      !connection.vault_folder_id
    ) {
      return NextResponse.json({
        error: 'Reconnect Google Drive to modify this deck.',
      }, { status: 409 });
    }

    await verifyDriveFile(
      user.id,
      storage.drive_file_id,
      connection.vault_folder_id
    );

    const payload = await readJsonFile<unknown>(user.id, storage.drive_file_id);

    if (
      !isObject(payload) ||
      payload.schemaVersion !== 1 ||
      payload.resourceId !== resourceId ||
      !Array.isArray(payload.cards) ||
      !payload.cards.every(validCard)
    ) {
      throw new Error('Invalid deck content.');
    }

    const { data: rows, error: rowsError } = await supabase
      .from('vault_flashcard_cards')
      .select('id,resource_id,position,created_at,updated_at')
      .eq('resource_id', resourceId)
      .order('position', { ascending: true })
      .order('created_at', { ascending: true });

    if (rowsError || !rows) {
      throw new Error('Could not retrieve card records.');
    }

    const storedCards = payload.cards as Card[];

    if (
      storedCards.length !== rows.length ||
      rows.some(row => !storedCards.some(card => card.id === row.id))
    ) {
      throw new Error('Deck content and card records do not match.');
    }

    return await operation(
      supabase,
      admin,
      user.id,
      resourceId,
      payload as DeckPayload,
      rows as CardRow[],
      storage.drive_file_id
    );
  } catch {
    return NextResponse.json({
      error: 'The deck could not be updated safely. Its storage may need repair.',
    }, { status: 500 });
  } finally {
    await admin.rpc('release_resource_mutation_lock', {
      p_resource_id: resourceId,
      p_lock_token: lockToken,
    });
  }
}

async function savePayload(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  resourceId: string,
  fileId: string,
  payload: DeckPayload
) {
  const hash = await updateJsonFile(userId, fileId, payload);

  const { error } = await admin
    .from('vault_resource_storage_locations')
    .update({
      content_sha256: hash,
      status: 'ready',
      last_verified_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('resource_id', resourceId)
    .eq('storage_role', 'primary');

  if (error) {
    await markStorageFailed(admin, resourceId);
    throw new Error('Could not synchronize the storage record.');
  }
}

async function restorePayloadOrMarkFailed(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  resourceId: string,
  fileId: string,
  previousPayload: DeckPayload
): Promise<void> {
  try {
    await savePayload(
      admin,
      userId,
      resourceId,
      fileId,
      previousPayload
    );
  } catch {
    await markStorageFailed(admin, resourceId);
  }
}
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return handleMutation(request, context, async (
    supabase, admin, userId, resourceId, payload, rows, fileId
  ) => {
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    if (!isObject(body) || !isObject(body.card)) {
      return NextResponse.json({ error: 'Card details are required.' }, { status: 400 });
    }

    const input = body.card;
    const front = typeof input.front === 'string' ? input.front.trim() : '';
    const back = typeof input.back === 'string' ? input.back.trim() : '';
    const position = input.position === undefined
      ? Math.max(-1, ...rows.map(row => row.position)) + 1
      : input.position;

    if (
      !front ||
      !back ||
      front.length > 10000 ||
      back.length > 10000 ||
      !Number.isInteger(position) ||
      (position as number) < 0 ||
      (input.explanation !== undefined &&
        input.explanation !== null &&
        typeof input.explanation !== 'string') ||
      (input.metadata !== undefined && !isObject(input.metadata))
    ) {
      return NextResponse.json({ error: 'Invalid card details.' }, { status: 400 });
    }

    const card: Card = {
      id: randomUUID(),
      front,
      back,
      explanation: typeof input.explanation === 'string'
        ? input.explanation.trim() || null
        : null,
      position: position as number,
      metadata: isObject(input.metadata) ? input.metadata : {},
    };

    const nextPayload = {
      ...payload,
      cards: [...payload.cards, card],
    };

    let driveWriteAttempted = false;

    try {
      driveWriteAttempted = true;
      await savePayload(admin, userId, resourceId, fileId, nextPayload);

      const { data: row, error } = await supabase
        .from('vault_flashcard_cards')
        .insert({
          id: card.id,
          resource_id: resourceId,
          front: null,
          back: null,
          explanation: null,
          position: card.position,
          metadata: {},
        })
        .select('id,resource_id,position,created_at,updated_at')
        .single();

      if (error || !row) {
        throw new Error('Could not save card identity.');
      }

      return NextResponse.json({
        card: {
          ...card,
          resource_id: resourceId,
          created_at: row.created_at,
          updated_at: row.updated_at,
        },
      }, { status: 201 });
    } catch {
      const { data: committedRow, error: reconcileError } = await supabase
        .from('vault_flashcard_cards')
        .select('id,resource_id,position,created_at,updated_at')
        .eq('id', card.id)
        .eq('resource_id', resourceId)
        .maybeSingle();

      if (reconcileError) {
        await markStorageFailed(admin, resourceId);
        return NextResponse.json({
          error: 'The card save could not be verified. Storage may need repair.',
        }, { status: 500 });
      }

      if (committedRow) {
        if (committedRow.position !== card.position) {
          await markStorageFailed(admin, resourceId);
          return NextResponse.json({
            error: 'The saved card identity is inconsistent. Storage may need repair.',
          }, { status: 500 });
        }

        return NextResponse.json({
          card: {
            ...card,
            resource_id: resourceId,
            created_at: committedRow.created_at,
            updated_at: committedRow.updated_at,
          },
        }, { status: 201 });
      }

      if (driveWriteAttempted) {
        await restorePayloadOrMarkFailed(
          admin, userId, resourceId, fileId, payload
        );
      }

      return NextResponse.json({
        error: 'The card could not be added safely. Storage may need repair.',
      }, { status: 500 });
    }
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return handleMutation(request, context, async (
    supabase, admin, userId, resourceId, payload, rows, fileId
  ) => {
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    if (!isObject(body) || typeof body.cardId !== 'string' || !isObject(body.changes)) {
      return NextResponse.json({ error: 'Card ID and changes are required.' }, { status: 400 });
    }

    const row = rows.find(item => item.id === body.cardId);
    const index = payload.cards.findIndex(card => card.id === body.cardId);

    if (!row || index < 0) {
      return NextResponse.json({ error: 'Card not found.' }, { status: 404 });
    }

    const changes = body.changes;
    const allowed = ['front', 'back', 'explanation', 'position', 'metadata'];

    if (Object.keys(changes).length === 0 ||
        Object.keys(changes).some(key => !allowed.includes(key))) {
      return NextResponse.json({ error: 'Invalid card changes.' }, { status: 400 });
    }

    const card = { ...payload.cards[index] };

    if ('front' in changes) {
      if (typeof changes.front !== 'string' || !changes.front.trim() || changes.front.length > 10000) {
        return NextResponse.json({ error: 'Invalid card front.' }, { status: 400 });
      }
      card.front = changes.front.trim();
    }

    if ('back' in changes) {
      if (typeof changes.back !== 'string' || !changes.back.trim() || changes.back.length > 10000) {
        return NextResponse.json({ error: 'Invalid card back.' }, { status: 400 });
      }
      card.back = changes.back.trim();
    }

    if ('explanation' in changes) {
      if (changes.explanation !== null && typeof changes.explanation !== 'string') {
        return NextResponse.json({ error: 'Invalid explanation.' }, { status: 400 });
      }
      card.explanation = typeof changes.explanation === 'string'
        ? changes.explanation.trim() || null
        : null;
    }

    if ('position' in changes) {
      if (!Number.isInteger(changes.position) || (changes.position as number) < 0) {
        return NextResponse.json({ error: 'Invalid card position.' }, { status: 400 });
      }
      card.position = changes.position as number;
    }

    if ('metadata' in changes) {
      if (!isObject(changes.metadata)) {
        return NextResponse.json({ error: 'Invalid card metadata.' }, { status: 400 });
      }
      card.metadata = changes.metadata;
    }

    const nextPayload = { ...payload, cards: [...payload.cards] };
    nextPayload.cards[index] = card;

    let driveWriteAttempted = false;
    let databaseUpdateAttempted = false;

    try {
      driveWriteAttempted = true;
      await savePayload(admin, userId, resourceId, fileId, nextPayload);

      const rowChanges: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if ('position' in changes) rowChanges.position = card.position;
      if ('metadata' in changes) rowChanges.metadata = card.metadata;

      databaseUpdateAttempted = true;
      const { data, error } = await supabase
        .from('vault_flashcard_cards')
        .update(rowChanges)
        .eq('id', card.id)
        .eq('resource_id', resourceId)
        .select('id,resource_id,position,created_at,updated_at')
        .single();

      if (error || !data) {
        throw new Error('Could not update card metadata.');
      }

      const updatedRow = data as CardRow;

      return NextResponse.json({
        card: {
          ...card,
          resource_id: resourceId,
          position: updatedRow.position,
          created_at: updatedRow.created_at,
          updated_at: updatedRow.updated_at,
        },
      });
    } catch {
      if (!databaseUpdateAttempted) {
        if (driveWriteAttempted) {
          await restorePayloadOrMarkFailed(
            admin, userId, resourceId, fileId, payload
          );
        }
        return NextResponse.json({
          error: 'The card could not be updated safely. Storage may need repair.',
        }, { status: 500 });
      }

      const { data: committedRow, error: reconcileError } = await supabase
        .from('vault_flashcard_cards')
        .select('id,resource_id,position,metadata,created_at,updated_at')
        .eq('id', card.id)
        .eq('resource_id', resourceId)
        .maybeSingle();

      if (reconcileError || !committedRow) {
        await markStorageFailed(admin, resourceId);
        return NextResponse.json({
          error: 'The card update could not be verified. Storage may need repair.',
        }, { status: 500 });
      }

      const normalize = (value: unknown): unknown => {
        if (Array.isArray(value)) return value.map(normalize);
        if (isObject(value)) {
          return Object.fromEntries(
            Object.keys(value).sort().map(key => [key, normalize(value[key])])
          );
        }
        return value;
      };

      const positionMatches =
        !('position' in changes) || committedRow.position === card.position;
      const metadataMatches =
        !('metadata' in changes) ||
        JSON.stringify(normalize(committedRow.metadata)) ===
        JSON.stringify(normalize(card.metadata));

      if (!positionMatches || !metadataMatches) {
        await markStorageFailed(admin, resourceId);
        return NextResponse.json({
          error: 'The card update could not be confirmed. Storage may need repair.',
        }, { status: 500 });
      }

      return NextResponse.json({
        card: {
          ...card,
          resource_id: resourceId,
          position: committedRow.position,
          created_at: committedRow.created_at,
          updated_at: committedRow.updated_at,
        },
      });
    }
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return handleMutation(request, context, async (
    supabase, admin, userId, resourceId, payload, rows, fileId
  ) => {
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    if (!isObject(body) || typeof body.cardId !== 'string') {
      return NextResponse.json({ error: 'Card ID is required.' }, { status: 400 });
    }

    const row = rows.find(item => item.id === body.cardId);

    if (!row) {
      return NextResponse.json({ error: 'Card not found.' }, { status: 404 });
    }

    const nextPayload = {
      ...payload,
      cards: payload.cards.filter(card => card.id !== body.cardId),
    };

    let driveWriteAttempted = false;

    try {
      driveWriteAttempted = true;
      await savePayload(admin, userId, resourceId, fileId, nextPayload);

      const { error } = await supabase
        .from('vault_flashcard_cards')
        .delete()
        .eq('id', body.cardId)
        .eq('resource_id', resourceId);

      if (error) {
        throw new Error('Could not delete card identity.');
      }

      return NextResponse.json({ deleted: true, cardId: body.cardId });
    } catch {
      const { data: remainingRow, error: reconcileError } = await supabase
        .from('vault_flashcard_cards')
        .select('id')
        .eq('id', body.cardId)
        .eq('resource_id', resourceId)
        .maybeSingle();

      if (reconcileError) {
        await markStorageFailed(admin, resourceId);
        return NextResponse.json({
          error: 'The card deletion could not be verified. Storage may need repair.',
        }, { status: 500 });
      }

      if (!remainingRow) {
        return NextResponse.json({ deleted: true, cardId: body.cardId });
      }

      if (driveWriteAttempted) {
        await restorePayloadOrMarkFailed(
          admin, userId, resourceId, fileId, payload
        );
      }

      return NextResponse.json({
        error: 'The card could not be deleted safely. Storage may need repair.',
      }, { status: 500 });
    }
  });
}
