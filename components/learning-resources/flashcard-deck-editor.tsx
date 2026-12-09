'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import {
  addFlashcard,
  deleteFlashcard,
  getFlashcardDeck,
  updateFlashcard,
} from '@/lib/learning-resources';
import type { Flashcard, LearningResource } from '@/lib/learning-resources';

type Props = {
  resourceId: string;
  onClose: () => void;
  onChanged?: () => void;
};

export function FlashcardDeckEditor({ resourceId, onClose, onChanged }: Props) {
  const [resource, setResource] = useState<LearningResource | null>(null);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [explanation, setExplanation] = useState('');
  const [editingId, setEditingId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await getFlashcardDeck(resourceId);
      setResource(result.resource);
      setCards(result.cards);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this deck.');
    } finally {
      setLoading(false);
    }
  }, [resourceId]);

  useEffect(() => {
    void load();
  }, [load]);

  function resetForm() {
    setFront('');
    setBack('');
    setExplanation('');
    setEditingId('');
  }

  function startEditing(card: Flashcard) {
    setEditingId(card.id);
    setFront(card.front);
    setBack(card.back);
    setExplanation(card.explanation ?? '');
    setError('');
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !front.trim() || !back.trim()) return;

    setSaving(true);
    setError('');

    try {
      const input = {
        front: front.trim(),
        back: back.trim(),
        explanation: explanation.trim() || null,
      };

      if (editingId) {
        const updated = await updateFlashcard(editingId, input);
        setCards(current => current.map(card => card.id === editingId ? updated : card));
      } else {
        const created = await addFlashcard(resourceId, input);
        setCards(current => [...current, created].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)));
      }

      resetForm();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this card.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(card: Flashcard) {
    if (saving) return;
    if (!window.confirm('Delete this flashcard? This cannot be undone.')) return;

    setSaving(true);
    setError('');
    try {
      await deleteFlashcard(card.id);
      setCards(current => current.filter(item => item.id !== card.id));
      if (editingId === card.id) resetForm();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete this card.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="flashcard-editor">
      <div className="flashcard-editor-header">
        <button type="button" className="outline-button" onClick={onClose}>
          <ArrowLeft size={14} /> Back to collections
        </button>
        <div>
          <h2>{resource?.title ?? 'Flashcard deck'}</h2>
          <p>{cards.length} {cards.length === 1 ? 'card' : 'cards'}</p>
        </div>
      </div>

      {error && <div className="collections-error" role="alert">{error}</div>}

      {loading ? (
        <div className="empty-state">
          <h3>Loading flashcards</h3>
          <p>Your deck is being retrieved.</p>
        </div>
      ) : (
        <>
          <form className="flashcard-editor-form" onSubmit={handleSubmit}>
            <div className="flashcard-editor-form-heading">
              <h3>{editingId ? 'Edit flashcard' : 'Add a flashcard'}</h3>
              {editingId && (
                <button type="button" className="collections-remove" onClick={resetForm} aria-label="Cancel editing">
                  <X size={16} />
                </button>
              )}
            </div>

            <label>
              Front
              <textarea value={front} onChange={event => setFront(event.target.value)} required maxLength={10000} rows={3} />
            </label>
            <label>
              Back
              <textarea value={back} onChange={event => setBack(event.target.value)} required maxLength={10000} rows={3} />
            </label>
            <label>
              Explanation <span>(optional)</span>
              <textarea value={explanation} onChange={event => setExplanation(event.target.value)} rows={2} />
            </label>
            <button type="submit" className="primary-button" disabled={saving || !front.trim() || !back.trim()}>
              {editingId ? <Save size={15} /> : <Plus size={15} />}
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Add flashcard'}
            </button>
          </form>

          <div className="flashcard-editor-list">
            <h3>Your flashcards</h3>
            {cards.length === 0 ? (
              <p className="flashcard-editor-empty">No flashcards in this deck yet.</p>
            ) : cards.map((card, index) => (
              <article className="flashcard-editor-card" key={card.id}>
                <div className="flashcard-editor-card-number">{index + 1}</div>
                <div className="flashcard-editor-card-content">
                  <strong>{card.front}</strong>
                  <p>{card.back}</p>
                  {card.explanation && <small>{card.explanation}</small>}
                </div>
                <div className="flashcard-editor-card-actions">
                  <button type="button" className="collections-remove" title="Edit flashcard" aria-label={`Edit flashcard ${index + 1}`} onClick={() => startEditing(card)} disabled={saving}>
                    <Pencil size={15} />
                  </button>
                  <button type="button" className="collections-remove" title="Delete flashcard" aria-label={`Delete flashcard ${index + 1}`} onClick={() => void handleDelete(card)} disabled={saving}>
                    <Trash2 size={15} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}