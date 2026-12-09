'use client';

import { useCallback, useEffect, useState } from 'react';
import { Layers3, Plus, RefreshCw, BookOpen } from 'lucide-react';
import {
  createFlashcardDeck,
  listMyResources,
} from '@/lib/learning-resources';
import type { LearningResource } from '@/lib/learning-resources';
import { FlashcardDeckEditor } from './flashcard-deck-editor';

export function MyFlashcardDecks() {
  const [decks, setDecks] = useState<LearningResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [selectedId, setSelectedId] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setDecks(await listMyResources('flashcard_deck'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your flashcard decks.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createDeck(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    setSaving(true);
    setError('');

    try {
      const result = await createFlashcardDeck(
        {
          ownership: 'personal',
          title,
          description,
          source: 'manual',
        },
        [{ front, back }],
      );

      setDecks(current => [
        result.resource,
        ...current.filter(deck => deck.id !== result.resource.id),
      ]);
      setTitle('');
      setDescription('');
      setFront('');
      setBack('');
      setShowForm(false);
      setSelectedId(result.resource.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create this deck.');
    } finally {
      setSaving(false);
    }
  }

  if (selectedId) {
    return (
      <FlashcardDeckEditor
        resourceId={selectedId}
        onClose={() => setSelectedId('')}
        onChanged={() => void load()}
      />
    );
  }

  return (
    <section className="my-decks-section">
      <div className="my-decks-heading">
        <div>
          <div className="eyebrow">YOUR RESOURCES</div>
          <h2>My flashcard decks</h2>
          <p className="subheading">Decks you've created and manage yourself.</p>
        </div>
        <div className="my-decks-actions">
          <button
            type="button"
            className="outline-button"
            onClick={() => void load()}
            disabled={loading}
            aria-label="Refresh flashcard decks"
          >
            <RefreshCw size={14} />
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={() => setShowForm(value => !value)}
          >
            <Plus size={14} /> New deck
          </button>
        </div>
      </div>

      {error && <div className="collections-error" role="alert">{error}</div>}

      {showForm && (
        <form className="my-deck-form" onSubmit={event => void createDeck(event)}>
          <h3>Create a flashcard deck</h3>

          <label>
            Deck title
            <input
              value={title}
              onChange={event => setTitle(event.target.value)}
              placeholder="e.g. Upper limb anatomy"
              maxLength={120}
              required
            />
          </label>

          <label>
            Description <span>(optional)</span>
            <textarea
              value={description}
              onChange={event => setDescription(event.target.value)}
              placeholder="What will this deck cover?"
              maxLength={500}
              rows={2}
            />
          </label>

          <div className="my-deck-first-card">
            <strong>First flashcard</strong>
            <label>
              Front
              <textarea
                value={front}
                onChange={event => setFront(event.target.value)}
                placeholder="Question or prompt"
                rows={2}
                required
              />
            </label>
            <label>
              Back
              <textarea
                value={back}
                onChange={event => setBack(event.target.value)}
                placeholder="Answer"
                rows={2}
                required
              />
            </label>
          </div>

          <div className="my-deck-form-actions">
            <button
              type="button"
              className="outline-button"
              onClick={() => setShowForm(false)}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="primary-button" disabled={saving}>
              {saving ? 'Creating…' : 'Create deck'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="empty-state">
          <div className="empty-icon"><Layers3 size={21} /></div>
          <h3>Loading your decks</h3>
          <p>Your flashcard decks are being retrieved.</p>
        </div>
      ) : decks.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><BookOpen size={21} /></div>
          <h3>No flashcard decks yet</h3>
          <p>Create a deck to start building your own revision resources.</p>
        </div>
      ) : (
        <div className="collections-list">
          {decks.map(deck => (
            <article className="collections-item" key={deck.id}>
              <div className="collections-item-icon"><Layers3 size={19} /></div>
              <div className="collections-item-copy">
                <span className="eyebrow">PERSONAL FLASHCARD DECK</span>
                <h3>{deck.title}</h3>
                <p>{deck.description || 'Your personal revision deck.'}</p>
              </div>
              <button
                type="button"
                className="outline-button"
                onClick={() => setSelectedId(deck.id)}
              >
                Open
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}