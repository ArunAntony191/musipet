import React, { useEffect, useRef } from 'react';

let ytApiPromise = null;

function loadYouTubeIframeAPI() {
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      if (window.YT && window.YT.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube IFrame API unavailable'));
      }
    };

    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.onerror = () => reject(new Error('Failed to load YouTube IFrame API'));
      document.head.appendChild(tag);
    }
  });

  return ytApiPromise;
}

function mapYtError(code) {
  if (code === 2) return 'Invalid YouTube video ID';
  if (code === 5) return 'YouTube HTML5 player error';
  if (code === 100) return 'Video not found or removed';
  if (code === 101 || code === 150) return 'Owner disabled embedded playback';
  return `YouTube playback error (${code})`;
}

export default function AudioEngineView() {
  const audioRef = useRef(null);
  const ytContainerRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const activeEngineRef = useRef('html5'); // 'html5' | 'youtube'
  const volumeRef = useRef(0.8);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';
    audio.volume = volumeRef.current;
    audioRef.current = audio;

    let lastTimeSent = 0;
    let ytPollTimer = null;

    const emitStatus = (extra = {}) => {
      if (activeEngineRef.current === 'youtube' && ytPlayerRef.current) {
        const player = ytPlayerRef.current;
        const playerState = typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;
        const isPlaying = playerState === window.YT?.PlayerState?.PLAYING;
        const currentTime = typeof player.getCurrentTime === 'function' ? player.getCurrentTime() : 0;
        const duration = typeof player.getDuration === 'function' ? player.getDuration() : 0;

        window.musipetAPI?.sendAudioStatus?.({
          isPlaying: Boolean(isPlaying),
          currentTime: Number.isFinite(currentTime) ? currentTime : 0,
          duration: Number.isFinite(duration) ? duration : 0,
          volume: volumeRef.current,
          loading: playerState === window.YT?.PlayerState?.BUFFERING,
          error: null,
          ...extra,
        });
        return;
      }

      window.musipetAPI?.sendAudioStatus?.({
        isPlaying: !audio.paused && !audio.ended,
        currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
        duration: Number.isFinite(audio.duration) ? audio.duration : 0,
        volume: volumeRef.current,
        loading: false,
        error: null,
        ...extra,
      });
    };

    const stopYtPoll = () => {
      if (ytPollTimer) {
        clearInterval(ytPollTimer);
        ytPollTimer = null;
      }
    };

    const startYtPoll = () => {
      stopYtPoll();
      ytPollTimer = setInterval(() => {
        if (activeEngineRef.current === 'youtube') {
          emitStatus();
        }
      }, 300);
    };

    const ensureYouTubePlayer = async (videoId) => {
      const YT = await loadYouTubeIframeAPI();
      if (ytPlayerRef.current && typeof ytPlayerRef.current.loadVideoById === 'function') {
        ytPlayerRef.current.setVolume(Math.round(volumeRef.current * 100));
        ytPlayerRef.current.loadVideoById(videoId);
        return ytPlayerRef.current;
      }

      return new Promise((resolve) => {
        const player = new YT.Player(ytContainerRef.current, {
          width: '320',
          height: '180',
          videoId,
          playerVars: {
            autoplay: 1,
            controls: 1,
            rel: 0,
            playsinline: 1,
            enablejsapi: 1,
          },
          events: {
            onReady: () => {
              player.setVolume(Math.round(volumeRef.current * 100));
              player.playVideo();
              resolve(player);
            },
            onStateChange: (event) => {
              if (activeEngineRef.current !== 'youtube') return;
              const S = YT.PlayerState;
              if (event.data === S.PLAYING) {
                startYtPoll();
                emitStatus({ isPlaying: true, loading: false, error: null });
              } else if (event.data === S.PAUSED) {
                stopYtPoll();
                emitStatus({ isPlaying: false, loading: false });
              } else if (event.data === S.BUFFERING) {
                emitStatus({ loading: true });
              } else if (event.data === S.ENDED) {
                stopYtPoll();
                emitStatus({ isPlaying: false, loading: false });
                window.musipetAPI?.sendAudioEnded?.();
              }
            },
            onError: (event) => {
              if (activeEngineRef.current !== 'youtube') return;
              stopYtPoll();
              emitStatus({
                isPlaying: false,
                loading: false,
                error: mapYtError(event?.data),
              });
            },
          },
        });
        ytPlayerRef.current = player;
      });
    };

    const onPlay = () => {
      if (activeEngineRef.current === 'html5') {
        emitStatus({ isPlaying: true, loading: false, error: null });
      }
    };
    const onPause = () => {
      if (activeEngineRef.current === 'html5') {
        emitStatus({ isPlaying: false });
      }
    };
    const onLoadedMetadata = () => {
      if (activeEngineRef.current === 'html5') emitStatus();
    };
    const onWaiting = () => {
      if (activeEngineRef.current === 'html5') emitStatus({ loading: true });
    };
    const onCanPlay = () => {
      if (activeEngineRef.current === 'html5') emitStatus({ loading: false });
    };
    const onTimeUpdate = () => {
      if (activeEngineRef.current !== 'html5') return;
      const now = Date.now();
      if (now - lastTimeSent >= 250) {
        lastTimeSent = now;
        emitStatus();
      }
    };
    const onEnded = () => {
      if (activeEngineRef.current !== 'html5') return;
      emitStatus({ isPlaying: false });
      window.musipetAPI?.sendAudioEnded?.();
    };
    const onError = () => {
      if (activeEngineRef.current !== 'html5') return;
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

      if (cmd.type === 'load-and-play' && cmd.track) {
        if (cmd.track.source === 'youtube' && cmd.track.videoId) {
          audio.pause();
          audio.src = '';
          activeEngineRef.current = 'youtube';
          emitStatus({ isPlaying: false, currentTime: 0, loading: true, error: null });
          try {
            await ensureYouTubePlayer(cmd.track.videoId);
          } catch (err) {
            emitStatus({
              isPlaying: false,
              loading: false,
              error: err?.message || 'Failed to start YouTube player',
            });
          }
          return;
        }

        if (cmd.track.streamUrl) {
          stopYtPoll();
          ytPlayerRef.current?.stopVideo?.();
          activeEngineRef.current = 'html5';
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
        }
      } else if (cmd.type === 'play') {
        if (activeEngineRef.current === 'youtube') {
          ytPlayerRef.current?.playVideo?.();
        } else {
          try {
            await audio.play();
          } catch (err) {
            emitStatus({
              isPlaying: false,
              loading: false,
              error: err?.message || 'Playback failed',
            });
          }
        }
      } else if (cmd.type === 'pause') {
        if (activeEngineRef.current === 'youtube') {
          ytPlayerRef.current?.pauseVideo?.();
        } else {
          audio.pause();
        }
      } else if (cmd.type === 'stop') {
        stopYtPoll();
        ytPlayerRef.current?.stopVideo?.();
        audio.pause();
        audio.currentTime = 0;
        emitStatus({ isPlaying: false, currentTime: 0, loading: false, error: null });
      } else if (cmd.type === 'seek' && typeof cmd.time === 'number') {
        if (Number.isFinite(cmd.time)) {
          const target = Math.max(0, cmd.time);
          if (activeEngineRef.current === 'youtube') {
            ytPlayerRef.current?.seekTo?.(target, true);
          } else {
            audio.currentTime = target;
          }
          emitStatus();
        }
      } else if (cmd.type === 'set-volume' && typeof cmd.volume === 'number') {
        const clamped = Math.min(1, Math.max(0, cmd.volume));
        volumeRef.current = clamped;
        audio.volume = clamped;
        ytPlayerRef.current?.setVolume?.(Math.round(clamped * 100));
        emitStatus();
      }
    });

    return () => {
      unsubCmd?.();
      stopYtPoll();
      ytPlayerRef.current?.destroy?.();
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

  return <div ref={ytContainerRef} style={{ width: 320, height: 180 }} />;
}
