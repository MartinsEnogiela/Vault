'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bookmark, BookOpen, Layers3, RefreshCw, Trash2 } from 'lucide-react';
import {
  listAccessibleResources,
  listSavedResources,
  removeSavedResource,
} from '@/lib/learning-resources';
import type { LearningResource, SavedResource, ResourceType } from '@/lib/learning-resources';
import { MyFlashcardDecks } from './my-flashcard-decks';

type Filter = 'all' | ResourceType;

const filters: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All saved' },
  { value: 'flashcard_deck', label: 'Flashcard decks' },
  { value: 'question', label: 'Saved questions' },
  { value: 'question_set', label: 'Saved sets' },
];

export function CollectionsView() {
  const [saved, setSaved] = useState<SavedResource[]>([]);
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [removingId, setRemovingId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [savedItems, accessibleItems] = await Promise.all([
        listSavedResources(),
        listAccessibleResources(),
      ]);
      setSaved(savedItems);
      setResources(accessibleItems);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your collections.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const resourceMap = useMemo(
    () => new Map(resources.map(resource => [resource.id, resource])),
    [resources],
  );

  const visibleItems = useMemo(
    () => filter === 'all'
      ? saved
      : saved.filter(item => item.saved_resource_type === filter),
    [saved, filter],
  );

  async function removeBookmark(item: SavedResource) {
    if (removingId) return;
    setRemovingId(item.id);
    setError('');
    try {
      await removeSavedResource(item.id);
      setSaved(current => current.filter(entry => entry.id !== item.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove this bookmark.');
    } finally {
      setRemovingId('');
    }
  }

  return (
    <section className="collections-view">
      <div className="page-intro">
        <div className="eyebrow">YOUR LEARNING SPACE</div>
        <h1>My collections</h1>
        <p className="subheading">Your saved learning resources, gathered in one place.</p>
      </div>

      <MyFlashcardDecks />

      <div className="collections-toolbar">
        <div className="collections-filters" role="group" aria-label="Filter saved resources">
          {filters.map(item => (
            <button
              type="button"
              key={item.value}
              className={filter === item.value ? 'collections-filter active' : 'collections-filter'}
              onClick={() => setFilter(item.value)}
            >
              {item.label}
              {item.value === 'all' && <span>{saved.length}</span>}
            </button>
          ))}
        </div>
        <button type="button" className="outline-button" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {error && <div className="collections-error" role="alert">{error}</div>}

      {loading ? (
        <div className="empty-state">
          <div className="empty-icon"><Bookmark size={21} /></div>
          <h3>Loading your collections</h3>
          <p>Your saved resources are being retrieved.</p>
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><Bookmark size={21} /></div>
          <h3>{saved.length === 0 ? 'Your collection is empty' : 'Nothing in this collection yet'}</h3>
          <p>
            {saved.length === 0
              ? 'Save flashcard decks, questions and sets as you discover useful learning resources.'
              : 'Resources you save in this category will appear here.'}
          </p>
        </div>
      ) : (
        <div className="collections-list">
          {visibleItems.map(item => {
            const resource = item.resource_id
              ? resourceMap.get(item.resource_id)
              : undefined;
            const unavailable = !resource;
            const Icon = item.saved_resource_type === 'flashcard_deck'
              ? Layers3
              : item.saved_resource_type === 'question_set'
                ? BookOpen
                : Bookmark;

            return (
              <article className="collections-item" key={item.id}>
                <div className="collections-item-icon"><Icon size={19} /></div>
                <div className="collections-item-copy">
                  <span className="eyebrow">
                    {item.saved_resource_type === 'flashcard_deck'
                      ? 'FLASHCARD DECK'
                      : item.saved_resource_type === 'question_set'
                        ? 'QUESTION SET'
                        : 'SAVED QUESTIONS'}
                  </span>
                  <h3>{resource?.title ?? item.saved_title}</h3>
                  <p>
                    {unavailable
                      ? 'This resource is currently unavailable to you.'
                      : `${resource.ownership_type === 'personal' ? 'Personal resource' : 'Group resource'}${resource.description ? ` · ${resource.description}` : ''}`}
                  </p>
                  {unavailable && <span className="collections-unavailable">Unavailable</span>}
                </div>
                <button
                  type="button"
                  className="collections-remove"
                  title="Remove bookmark"
                  aria-label={`Remove ${item.saved_title} from My collections`}
                  disabled={removingId === item.id}
                  onClick={() => void removeBookmark(item)}
                >
                  <Trash2 size={16} />
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}