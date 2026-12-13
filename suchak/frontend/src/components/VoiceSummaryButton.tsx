import { speakSuchakVoice, stopSuchakVoice, useVoiceState } from '../lib/voice.ts';

export function VoiceSummaryButton({
  summaryText,
  voiceId,
  label = 'Speak Summary',
  compact = false,
  disabled = false,
}: {
  summaryText: string;
  voiceId: string;
  label?: string;
  compact?: boolean;
  disabled?: boolean;
}) {
  const voice = useVoiceState();
  const isThisLoading = voice.status === 'loading' && voice.activeId === voiceId;
  const isThisSpeaking = voice.status === 'speaking' && voice.activeId === voiceId;
  const isActive = isThisLoading || isThisSpeaking;

  const handleClick = () => {
    if (isActive) {
      stopSuchakVoice();
      return;
    }
    if (!summaryText.trim()) return;
    void speakSuchakVoice(summaryText, voice.language, voiceId);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled || (!summaryText.trim() && !isActive)}
      aria-label={isActive ? 'Stop voice output' : label}
      title={isActive ? 'Stop speaking' : label}
      className={`inline-flex items-center gap-1.5 rounded-DEFAULT border transition-all disabled:opacity-45 disabled:pointer-events-none ${
        compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-label-md'
      } font-label font-medium ${
        isActive
          ? 'bg-dark-error-container border-dark-error/45 text-dark-on-error-container'
          : 'bg-dark-surface-container border-dark-secondary/40 text-dark-secondary hover:bg-dark-surface-container-high hover:border-dark-primary/60 hover:text-dark-primary'
      }`}
    >
      <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
        {isThisLoading ? 'hourglass_top' : isThisSpeaking ? 'stop_circle' : 'volume_up'}
      </span>
      <span>
        {isThisLoading ? 'Preparing Audio...' : isThisSpeaking ? 'Stop Audio' : label}
      </span>
    </button>
  );
}
