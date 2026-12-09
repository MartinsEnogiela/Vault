import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  createJsonFile,
  readJsonFile,
  verifyDriveFile,
} from '@/lib/google-drive/files';
import { googleDriveFetch } from '@/lib/google-drive/client';

const SOURCES = [
  'manual', 'anki', 'csv', 'tsv', 'ai_paste',
  'ocr', 'assessment_import', 'imported',
] as const;

type DeckCard = {
  id: string;
  front: string;
  back: string;
  explanation: string | null;
  position: number;
  metadata: Record<string, unknown>;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');

  if (!origin || origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  }

  let resourceId: string | null = null;
  let driveFileId: string | null = null;

  try {
    const body: unknown = await request.json();

    if (!isObject(body) || !isObject(body.resource)) {
      return NextResponse.json({ error: 'Invalid deck details.' }, { status: 400 });
    }

    const input = body.resource;
    const title = typeof input.title === 'string' ? input.title.trim() : '';

    if (!title || title.length > 200) {
      return NextResponse.json({ error: 'Enter a valid deck title.' }, { status: 400 });
    }

    if (input.ownership !== 'personal') {
      return NextResponse.json({
        error: 'Group deck creation is not available yet.',
      }, { status: 400 });
    }

    const description =
      typeof input.description === 'string' ? input.description.trim() : '';

    const learningStage =
      input.learningStage === 'Preclinicals' || input.learningStage === 'Clinicals'
        ? input.learningStage
        : null;

    const source =
      typeof input.source === 'string' &&
      SOURCES.includes(input.source as typeof SOURCES[number])
        ? input.source
        : 'manual';

    const metadata = isObject(input.metadata) ? input.metadata : {};

    if (!Array.isArray(body.cards) || body.cards.length < 1 || body.cards.length > 1000) {
      return NextResponse.json({
        error: 'A deck must contain between 1 and 1,000 cards.',
      }, { status: 400 });
    }

    const cards: DeckCard[] = [];

    for (let index = 0; index < body.cards.length; index++) {
      const item = body.cards[index];

      if (!isObject(item)) {
        return NextResponse.json({ error: `Card ${index + 1} is invalid.` }, { status: 400 });
      }

      const front = typeof item.front === 'string' ? item.front.trim() : '';
      const back = typeof item.back === 'string' ? item.back.trim() : '';
      const position = item.position === undefined ? index : item.position;

      if (!front || !back || !Number.isInteger(position) || (position as number) < 0) {
        return NextResponse.json({
          error: `Card ${index + 1} needs a front, back, and valid position.`,
        }, { status: 400 });
      }

      cards.push({
        id: randomUUID(),
        front,
        back,
        explanation:
          typeof item.explanation === 'string' && item.explanation.trim()
            ? item.explanation.trim()
            : null,
        position: position as number,
        metadata: isObject(item.metadata) ? item.metadata : {},
      });
    }

    const admin = createAdminClient();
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
        error: 'Connect or reconnect Google Drive before creating a deck.',
      }, { status: 409 });
    }

    const { data: resource, error: resourceError } = await supabase
      .from('vault_learning_resources')
      .insert({
        created_by: user.id,
        ownership_type: 'personal',
        owner_id: user.id,
        home_group_id: null,
        resource_type: 'flashcard_deck',
        title,
        description,
        learning_stage: learningStage,
        source_type: source,
        metadata,
      })
      .select('*')
      .single();

    if (resourceError || !resource) {
      throw new Error('Could not create the resource record.');
    }

    resourceId = resource.id;

    const payload = {
      schemaVersion: 1,
      resourceId,
      cards,
    };

    const uploaded = await createJsonFile(
      user.id,
      connection.vault_folder_id,
      `flashcard-deck-${resourceId}.json`,
      payload
    );

    driveFileId = uploaded.file.id;

    await verifyDriveFile(
      user.id,
      driveFileId,
      connection.vault_folder_id
    );

    const { data: cardRows, error: cardsError } = await supabase
      .from('vault_flashcard_cards')
      .insert(cards.map(card => ({
        id: card.id,
        resource_id: resourceId,
        front: null,
        back: null,
        explanation: null,
        position: card.position,
        metadata: {},
      })))
      .select('id,resource_id,position,created_at,updated_at');

    if (cardsError || !cardRows) {
      throw new Error('Could not save the flashcard records.');
    }

    const { error: storageError } = await admin
      .from('vault_resource_storage_locations')
      .insert({
        resource_id: resourceId,
        storage_role: 'primary',
        connection_user_id: user.id,
        drive_file_id: driveFileId,
        mime_type: 'application/json',
        content_sha256: uploaded.contentSha256,
        status: 'ready',
        last_verified_at: new Date().toISOString(),
      });

    if (storageError) {
      throw new Error('Could not save the resource storage location.');
    }

    const savedCards = cards.map(card => {
      const row = cardRows.find(item => item.id === card.id);

      return {
        ...card,
        resource_id: resourceId,
        created_at: row?.created_at ?? resource.created_at,
        updated_at: row?.updated_at ?? resource.updated_at,
      };
    });

    return NextResponse.json({
      resource,
      cards: savedCards,
    }, { status: 201 });
  } catch {
    let driveCleanupSucceeded = !driveFileId;

    if (driveFileId) {
      try {
        await googleDriveFetch(
          user.id,
          `/drive/v3/files/${encodeURIComponent(driveFileId)}`,
          { method: 'DELETE' }
        );
        driveCleanupSucceeded = true;
      } catch {
        driveCleanupSucceeded = false;
      }
    }

    if (resourceId && driveFileId && !driveCleanupSucceeded) {
      try {
        const recoveryAdmin = createAdminClient();
        const { error: recoveryError } = await recoveryAdmin
          .from('vault_resource_storage_locations')
          .upsert({
            resource_id: resourceId,
            storage_role: 'primary',
            connection_user_id: user.id,
            drive_file_id: driveFileId,
            mime_type: 'application/json',
            status: 'failed',
            updated_at: new Date().toISOString(),
          }, { onConflict: 'resource_id,storage_role' });

        if (recoveryError) {
          // Preserve the resource record even if its recovery pointer fails.
        }
      } catch {
        // Preserve the resource record for possible manual recovery.
      }
    } else if (resourceId) {
      const { error: cleanupError } = await supabase
        .from('vault_learning_resources')
        .delete()
        .eq('id', resourceId);

      if (cleanupError) {
        // Do not report successful cleanup when Supabase deletion fails.
      }
    }

    return NextResponse.json({
      error: 'The flashcard deck could not be created. Please check your resources before retrying.',
    }, { status: 500 });
  }
}


export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  }

  const resourceId = new URL(request.url).searchParams.get('id');

  if (!resourceId) {
    return NextResponse.json({ error: 'Resource ID is required.' }, { status: 400 });
  }

  try {
    // RLS authorizes access before any service-role storage lookup.
    const { data: resource, error: resourceError } = await supabase
      .from('vault_learning_resources')
      .select('*')
      .eq('id', resourceId)
      .eq('resource_type', 'flashcard_deck')
      .single();

    if (resourceError || !resource) {
      return NextResponse.json({ error: 'Deck not found or access denied.' }, { status: 404 });
    }

    if (resource.ownership_type !== 'personal' || resource.owner_id !== user.id) {
      return NextResponse.json({
        error: 'This deck storage type is not supported yet.',
      }, { status: 409 });
    }

    const { data: cardRows, error: cardsError } = await supabase
      .from('vault_flashcard_cards')
      .select('id,resource_id,position,created_at,updated_at')
      .eq('resource_id', resourceId)
      .order('position', { ascending: true })
      .order('created_at', { ascending: true });

    if (cardsError || !cardRows) {
      throw new Error('Could not retrieve flashcard records.');
    }

    const admin = createAdminClient();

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
        error: 'The deck storage is unavailable. Please reconnect Google Drive.',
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
        error: 'Reconnect Google Drive to access this deck.',
      }, { status: 409 });
    }

    await verifyDriveFile(
      user.id,
      storage.drive_file_id,
      connection.vault_folder_id
    );

    const payload = await readJsonFile<unknown>(
      user.id,
      storage.drive_file_id
    );

    if (
      !isObject(payload) ||
      payload.schemaVersion !== 1 ||
      payload.resourceId !== resourceId ||
      !Array.isArray(payload.cards)
    ) {
      throw new Error('Invalid deck content.');
    }

    const storedCards = payload.cards;

    if (storedCards.length !== cardRows.length) {
      throw new Error('Deck content and card records do not match.');
    }

    const cards = cardRows.map(row => {
      const card = storedCards.find(
        item => isObject(item) && item.id === row.id
      );

      if (
        !card ||
        !isObject(card) ||
        typeof card.front !== 'string' ||
        typeof card.back !== 'string' ||
        (card.explanation !== null && typeof card.explanation !== 'string') ||
        !Number.isInteger(card.position) ||
        !isObject(card.metadata)
      ) {
        throw new Error('A stored flashcard is invalid.');
      }

      return {
        id: row.id,
        resource_id: resourceId,
        front: card.front,
        back: card.back,
        explanation: card.explanation,
        position: row.position,
        metadata: card.metadata,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    });

    return NextResponse.json({ resource, cards });
  } catch {
    return NextResponse.json({
      error: 'Could not retrieve this flashcard deck.',
    }, { status: 500 });
  }
}