import React from 'react';
import { Mic, MessageCircle, RefreshCw, ShieldCheck } from 'lucide-react';
import type { InterventionLevel } from '@saga/shared/types/agents';
import { getRecordingCopy } from '@/lib/i18n/memoir-recording-copy';
import { InterventionLevelSelector } from './InterventionLevelSelector';

interface RecorderHubProps {
    onModeSelect: (mode: 'deep_dive' | 'chat') => void;
    interventionLevel?: InterventionLevel;
    onInterventionLevelChange?: (level: InterventionLevel) => void;
    projectTitle?: string;
    promptText?: string;
    comfortTip?: string;
    facilitatorNote?: string;
    onSwitchPrompt?: () => void;
    locale?: string;
}

export function RecorderHub({
    onModeSelect,
    interventionLevel,
    onInterventionLevelChange,
    projectTitle = 'New Story',
    promptText,
    comfortTip,
    facilitatorNote,
    onSwitchPrompt,
    locale = 'en',
}: RecorderHubProps) {
    const copy = getRecordingCopy(locale)
    const showInterventionSelector = interventionLevel && onInterventionLevelChange
    const topic = promptText || projectTitle
    const resolvedComfortTip = comfortTip || copy.defaultComfortTip
    const resolvedFacilitatorNote = facilitatorNote || copy.defaultFacilitatorNote

    return (
        <div className="flex flex-col items-center justify-center min-h-[60vh] p-6 space-y-8 animate-in fade-in duration-500">
            <div className="text-center space-y-2 max-w-2xl">
                <h2 className="text-2xl font-serif font-medium text-stone-800 dark:text-stone-100">
                    {copy.hubHeading}
                </h2>
                <p className="text-stone-600 dark:text-stone-400">
                    {copy.hubSubtitle}
                </p>
            </div>

            {/* Today's Gentle Topic Card */}
            <section
                aria-label={copy.gentleTopicAria}
                className="w-full max-w-2xl rounded-2xl border border-amber-200 bg-amber-50/70 p-5 shadow-sm space-y-3 dark:border-amber-900/50 dark:bg-amber-950/20"
            >
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                        {copy.gentleTopicLabel}
                    </span>
                    {onSwitchPrompt && (
                        <button
                            type="button"
                            onClick={onSwitchPrompt}
                            className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-stone-900 dark:text-amber-200 dark:hover:bg-amber-950/60"
                        >
                            <RefreshCw className="w-3.5 h-3.5" />
                            {copy.tryLighterQuestion}
                        </button>
                    )}
                </div>
                <p className="text-lg font-medium text-stone-900 dark:text-stone-100 leading-relaxed">
                    {topic}
                </p>
                <div className="space-y-1.5 text-sm text-stone-600 dark:text-stone-300">
                    <p>{resolvedComfortTip}</p>
                    <p className="text-xs text-stone-500 dark:text-stone-400">{resolvedFacilitatorNote}</p>
                </div>
            </section>

            {showInterventionSelector && (
                <InterventionLevelSelector
                    value={interventionLevel}
                    onChange={onInterventionLevelChange}
                />
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full max-w-2xl">
                {/* Chat Mode Card (Low-pressure starter) */}
                <button
                    type="button"
                    onClick={() => onModeSelect('chat')}
                    className="group relative flex flex-col items-center p-8 bg-white dark:bg-stone-900 rounded-2xl border-2 border-stone-200 dark:border-stone-800 hover:border-blue-500 dark:hover:border-blue-500 transition-all duration-300 hover:shadow-xl text-left"
                >
                    <div className="p-4 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 mb-4 group-hover:scale-110 transition-transform">
                        <MessageCircle className="w-8 h-8" />
                    </div>
                    <h3 className="text-xl font-semibold text-stone-800 dark:text-stone-100 mb-2">
                        {copy.quickChatTitle}
                    </h3>
                    <p className="text-sm text-stone-500 dark:text-stone-400 text-center">
                        {copy.quickChatDesc}
                    </p>
                    <span className="absolute top-4 right-4 text-xs font-medium px-2 py-1 bg-blue-50 dark:bg-blue-950/40 rounded-full text-blue-700 dark:text-blue-300">
                        {copy.quickChatBadge}
                    </span>
                </button>

                {/* Deep Dive Mode Card */}
                <button
                    type="button"
                    onClick={() => onModeSelect('deep_dive')}
                    className="group relative flex flex-col items-center p-8 bg-white dark:bg-stone-900 rounded-2xl border-2 border-stone-200 dark:border-stone-800 hover:border-amber-500 dark:hover:border-amber-500 transition-all duration-300 hover:shadow-xl text-left"
                >
                    <div className="p-4 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 mb-4 group-hover:scale-110 transition-transform">
                        <Mic className="w-8 h-8" />
                    </div>
                    <h3 className="text-xl font-semibold text-stone-800 dark:text-stone-100 mb-2">
                        {copy.deepDiveTitle}
                    </h3>
                    <p className="text-sm text-stone-500 dark:text-stone-400 text-center">
                        {copy.deepDiveDesc}
                    </p>
                    <span className="absolute top-4 right-4 text-xs font-medium px-2 py-1 bg-stone-100 dark:bg-stone-800 rounded-full text-stone-500">
                        {copy.deepDiveBadge}
                    </span>
                </button>
            </div>

            {/* Psychological Safety Reassurance Card */}
            <div className="w-full max-w-2xl p-4 bg-stone-50 dark:bg-stone-900/50 rounded-xl border border-stone-200 dark:border-stone-800 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                <p className="text-sm text-stone-600 dark:text-stone-400">
                    {copy.safetyReassurance}
                </p>
            </div>
        </div>
    );
}
