import React, { useEffect, useRef } from 'react';

export default function AudioEngineView() {
  const audioRef = useRef(null);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';
    audio.volume = 0.8;
    audioRef.current = audio;

    let lastTimeSent = 0;

    const emitStatus = (extra = {}) => {
      window.musipetAPI?.sendAudioStatus?.({
        isPlaying: !audio.paused && !audio.ended,
        currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
        duration: Number.isFinite(audio.duration) ? audio.duration : 0,
        volume: audio.volume,
        loading: false,
        error: null,
        ...extra,
      });
    };

    const onPlay = () => emitStatus({ isPlaying: true, loading: false, error: null });
    const onPause = () => emitStatus({ isPlaying: false });
    const onLoadedMetadata = () => emitStatus();
    const onWaiting = () => emitStatus({ loading: true });
    const onCanPlay = () => emitStatus({ loading: false });
    const onTimeUpdate = () => {
      const now = Date.now();
      if (now - lastTimeSent >= 250) {
        lastTimeSent = now;
        emitStatus();
      }
    };
    const onEnded = () => {
      emitStatus({ isPlaying: false });
      window.musipetAPI?.sendAudioEnded?.();
    };
    const onError = () => {
      const code = audio.error?.code;
      const msg =
        code === 4
          ? 'Audio format or stream not supported'
          : 'Failed to load audio stream';
      emitStatus({ isPlaying: false, loading: false, error: msg });
    };

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('canplay', onCanPlay);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    const unsubCmd = window.musipetAPI?.onAudioCommand?.(async (cmd) => {
      if (!cmd || !cmd.type) return;

      if (cmd.type === 'load-and-play' && cmd.track?.streamUrl) {
        try {
          emitStatus({ loading: true, error: null });
          audio.src = cmd.track.streamUrl;
          audio.load();
          await audio.play();
        } catch (err) {
          emitStatus({
            isPlaying: false,
            loading: false,
            error: err?.message || 'Playback failed',
          });
        }
      } else if (cmd.type === 'play') {
        try {
          await audio.play();
        } catch (err) {
          emitStatus({
            isPlaying: false,
            loading: false,
            error: err?.message || 'Playback failed',
          });
        }
      } else if (cmd.type === 'pause') {
        audio.pause();
      } else if (cmd.type === 'stop') {
        audio.pause();
        audio.currentTime = 0;
        emitStatus({ isPlaying: false, currentTime: 0, loading: false, error: null });
      } else if (cmd.type === 'seek' && typeof cmd.time === 'number') {
        if (Number.isFinite(cmd.time)) {
          audio.currentTime = Math.max(0, cmd.time);
          emitStatus();
        }
      } else if (cmd.type === 'set-volume' && typeof cmd.volume === 'number') {
        audio.volume = Math.min(1, Math.max(0, cmd.volume));
        emitStatus();
      }
    });

    return () => {
      unsubCmd?.();
      audio.pause();
      audio.src = '';
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('canplay', onCanPlay);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, []);

  return null;
}
