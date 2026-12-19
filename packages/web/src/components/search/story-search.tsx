'use client'

import React, { useState, useRef, useEffect } from 'react'
import { Search, X, Filter, Clock, TrendingUp } from 'lucide-react'
import { useSearch } from '../../hooks/use-search'
import { SearchResult } from '../../hooks/use-search'

interface StorySearchProps {
  projectId: string
  onResultClick?: (result: SearchResult) => void
  className?: string
}

interface SearchFilters {
  sortBy: 'relevance' | 'date'
  dateFrom?: Date
  dateTo?: Date
  chapterIds?: string[]
}

const SAFE_HIGHLIGHT_PATTERN = /<(b|mark)>([\s\S]*?)<\/\1>/gi

function renderSafeHighlightedHeadline(headline: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  let lastIndex = 0
  let key = 0
  let match: RegExpExecArray | null
  SAFE_HIGHLIGHT_PATTERN.lastIndex = 0

  while ((match = SAFE_HIGHLIGHT_PATTERN.exec(headline)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(headline.slice(lastIndex, match.index))
    }
    nodes.push(
      <mark key={key++} className="bg-amber-100 text-stone-900 rounded px-0.5 font-medium">
        {match[2]}
      </mark>,
    )
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < headline.length) {
    nodes.push(headline.slice(lastIndex))
  }

  return nodes
}

export function StorySearch({ projectId, onResultClick, className = '' }: StorySearchProps) {
  const {
    results,
    loading,
    error,
    query,
    total,
    hasMore,
    searchTime,
    suggestions,
    loadingSuggestions,
    setQuery,
    searchStories,
    loadMore,
    clearSearch
  } = useSearch(projectId)

  const [showSuggestions, setShowSuggestions] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [filters, setFilters] = useState<SearchFilters>({
    sortBy: 'relevance'
  })
  const [selectedSuggestion, setSelectedSuggestion] = useState(-1)

  const searchInputRef = useRef<HTMLInputElement>(null)
  const suggestionsRef = useRef<HTMLUListElement>(null)

  // Handle keyboard navigation for suggestions
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!showSuggestions || suggestions.length === 0) return

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        setSelectedSuggestion(prev => 
          prev < suggestions.length - 1 ? prev + 1 : prev
        )
        break
      case 'ArrowUp':
        e.preventDefault()
        setSelectedSuggestion(prev => prev > 0 ? prev - 1 : -1)
        break
      case 'Enter':
        e.preventDefault()
        if (selectedSuggestion >= 0) {
          handleSuggestionClick(suggestions[selectedSuggestion])
        } else if (query.trim()) {
          handleSearch()
        }
        break
      case 'Escape':
        setShowSuggestions(false)
        setSelectedSuggestion(-1)
        break
    }
  }

  const handleSuggestionClick = (suggestion: string) => {
    setQuery(suggestion)
    setShowSuggestions(false)
    setSelectedSuggestion(-1)
    searchStories(suggestion, filters)
  }

  const handleSearch = () => {
    if (query.trim()) {
      searchStories(query, filters)
      setShowSuggestions(false)
    }
  }

  const handleFilterChange = (newFilters: Partial<SearchFilters>) => {
    const updatedFilters = { ...filters, ...newFilters }
    setFilters(updatedFilters)
    if (query.trim()) {
      searchStories(query, updatedFilters)
    }
  }

  const handleClear = () => {
    clearSearch()
    setShowSuggestions(false)
    setSelectedSuggestion(-1)
    searchInputRef.current?.focus()
  }

  const formatSearchTime = (time: number) => {
    return time < 1000 ? `${time}ms` : `${(time / 1000).toFixed(2)}s`
  }

  const highlightText = (text: string, highlight: string) => {
    if (!highlight.trim()) return text
    
    const regex = new RegExp(`(${highlight.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi')
    const parts = text.split(regex)
    
    return parts.map((part, index) => 
      regex.test(part) ? (
        <mark key={index} className="bg-highlight text-highlight-foreground px-1 rounded">
          {part}
        </mark>
      ) : part
    )
  }

  // Close suggestions when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        suggestionsRef.current &&
        !suggestionsRef.current.contains(event.target as Node) &&
        !searchInputRef.current?.contains(event.target as Node)
      ) {
        setShowSuggestions(false)
        setSelectedSuggestion(-1)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  return (
    <div className={`w-full max-w-4xl mx-auto ${className}`}>
      {/* Search Input */}
      <div className="relative">
        <div
          className="relative"
          role="combobox"
          aria-expanded={showSuggestions}
          aria-haspopup="listbox"
          aria-owns="story-search-suggestions"
        >
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-5 h-5" />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setShowSuggestions(true)
              setSelectedSuggestion(-1)
            }}
            onKeyDown={handleKeyDown}
            onFocus={() => setShowSuggestions(true)}
            placeholder="Search stories by title or content..."
            className="w-full pl-10 pr-20 py-3 border border-border rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent text-lg"
            aria-label="Search stories"
            aria-autocomplete="list"
            aria-controls="story-search-suggestions"
          />
          <div className="absolute right-2 top-1/2 transform -translate-y-1/2 flex items-center space-x-2">
            <button
              onClick={() => setShowFilters(!showFilters)}
              className="p-1 text-muted-foreground hover:text-foreground transition-colors"
              aria-label="Toggle filters"
            >
              <Filter className="w-5 h-5" />
            </button>
            {query && (
              <button
                onClick={handleClear}
                className="p-1 text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Clear search"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Suggestions Dropdown */}
        {showSuggestions && suggestions.length > 0 && (
          <ul
            id="story-search-suggestions"
            ref={suggestionsRef}
            className="absolute z-10 w-full mt-1 bg-background border border-border rounded-lg shadow-lg max-h-60 overflow-y-auto"
            role="listbox"
          >
            {suggestions.map((suggestion, index) => (
              <li key={suggestion} role="presentation">
                <button
                  onClick={() => handleSuggestionClick(suggestion)}
                  className={`w-full px-4 py-2 text-left hover:bg-muted transition-colors ${
                    index === selectedSuggestion ? 'bg-primary/10 text-primary' : 'text-foreground'
                  }`}
                  role="option"
                  aria-selected={index === selectedSuggestion}
                >
                  <Search className="inline w-4 h-4 mr-2 text-muted-foreground" />
                  {suggestion}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Filters */}
      {showFilters && (
        <div className="mt-4 p-4 bg-muted rounded-lg border">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center space-x-2">
              <label htmlFor="sortBy" className="text-sm font-medium text-foreground">
                Sort by:
              </label>
              <select
                id="sortBy"
                value={filters.sortBy}
                onChange={(e) => handleFilterChange({ sortBy: e.target.value as 'relevance' | 'date' })}
                className="px-3 py-1 border border-border rounded text-sm focus:ring-2 focus:ring-primary"
              >
                <option value="relevance">Relevance</option>
                <option value="date">Date</option>
              </select>
            </div>

            <div className="flex items-center space-x-2">
              <label htmlFor="dateFrom" className="text-sm font-medium text-foreground">
                From:
              </label>
              <input
                id="dateFrom"
                type="date"
                value={filters.dateFrom?.toISOString().split('T')[0] || ''}
                onChange={(e) => handleFilterChange({ 
                  dateFrom: e.target.value ? new Date(e.target.value) : undefined 
                })}
                className="px-3 py-1 border border-border rounded text-sm focus:ring-2 focus:ring-primary"
              />
            </div>

            <div className="flex items-center space-x-2">
              <label htmlFor="dateTo" className="text-sm font-medium text-foreground">
                To:
              </label>
              <input
                id="dateTo"
                type="date"
                value={filters.dateTo?.toISOString().split('T')[0] || ''}
                onChange={(e) => handleFilterChange({ 
                  dateTo: e.target.value ? new Date(e.target.value) : undefined 
                })}
                className="px-3 py-1 border border-border rounded text-sm focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>
        </div>
      )}

      {/* Search Results */}
      {query && (
        <div className="mt-6">
          {/* Results Header */}
          {!loading && (
            <div className="flex items-center justify-between mb-4 text-sm text-muted-foreground">
              <div className="flex items-center space-x-4">
                <span>
                  {total > 0 ? `${total} result${total !== 1 ? 's' : ''}` : 'No results'}
                  {query && ` for "${query}"`}
                </span>
                {searchTime > 0 && (
                  <span className="flex items-center">
                    <Clock className="w-4 h-4 mr-1" />
                    {formatSearchTime(searchTime)}
                  </span>
                )}
              </div>
              {filters.sortBy === 'relevance' && total > 0 && (
                <span className="flex items-center text-primary">
                  <TrendingUp className="w-4 h-4 mr-1" />
                  Sorted by relevance
                </span>
              )}
            </div>
          )}

          {/* Loading State */}
          {loading && (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
              <span className="ml-2 text-muted-foreground">Searching...</span>
            </div>
          )}

          {/* Error State */}
          {error && (
            <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4 text-destructive">
              <p className="font-medium">Search Error</p>
              <p className="text-sm mt-1">{error}</p>
            </div>
          )}

          {/* Results List */}
          {!loading && !error && results.length > 0 && (
            <div className="space-y-4">
              {results.map((result) => (
                <div
                  key={result.story.id}
                  className="bg-background border border-border rounded-lg p-4 hover:shadow-md transition-shadow cursor-pointer"
                  onClick={() => onResultClick?.(result)}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <h3 className="font-medium text-foreground mb-2">
                        {result.story.title ? 
                          highlightText(result.story.title, query) : 
                          'Untitled Story'
                        }
                      </h3>
                      
                      {result.headline && (
                        <div className="text-muted-foreground text-sm mb-2 leading-relaxed">
                          {renderSafeHighlightedHeadline(result.headline)}
                        </div>
                      )}
                      
                      <div className="flex items-center space-x-4 text-xs text-muted-foreground">
                        <span>
                          {new Date(result.story.createdAt).toLocaleDateString()}
                        </span>
                        {result.story.audioDuration && (
                          <span>
                            {Math.floor(result.story.audioDuration / 60)}:
                            {(result.story.audioDuration % 60).toString().padStart(2, '0')}
                          </span>
                        )}
                        {filters.sortBy === 'relevance' && (
                          <span className="flex items-center">
                            <TrendingUp className="w-3 h-3 mr-1" />
                            {(result.rank * 100).toFixed(1)}% match
                          </span>
                        )}
                      </div>
                    </div>
                    
                    {result.story.photoUrl && (
                      <img
                        src={result.story.photoUrl}
                        alt="Story photo"
                        className="w-16 h-16 object-cover rounded-lg ml-4 flex-shrink-0"
                      />
                    )}
                  </div>
                </div>
              ))}

              {/* Load More Button */}
              {hasMore && (
                <div className="text-center pt-4">
                  <button
                    onClick={loadMore}
                    disabled={loading}
                    className="px-6 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {loading ? 'Loading...' : 'Load More Results'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* No Results */}
          {!loading && !error && query && results.length === 0 && (
            <div className="text-center py-8">
              <Search className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-medium text-foreground mb-2">No stories found</h3>
              <p className="text-muted-foreground mb-4">
                Try adjusting your search terms or filters
              </p>
              <button
                onClick={handleClear}
                className="text-primary hover:text-primary/90 font-medium"
              >
                Clear search
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
