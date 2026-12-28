// myetv-player-youtube-plugin.js

/**
 * MYETV Player - YouTube Plugin
 * File: myetv-player-youtube-plugin.js
 */
(function () {
    'use strict';

    class YouTubePlugin {
        constructor(player, options = {}) {
            this.player = player;
            this.options = {
                videoId: options.videoId || null,
                playlistId: options.playlistId || null,
                apiKey: options.apiKey || null,
                autoplay: options.autoplay !== undefined ? options.autoplay : false,
                showYouTubeUI: options.showYouTubeUI !== undefined ? options.showYouTubeUI : false,
                noCookie: options.noCookie !== undefined ? options.noCookie : false,
                showNativeControlsButton: options.showNativeControlsButton !== undefined ? options.showNativeControlsButton : true,
                rememberNativeControlsPreference: options.rememberNativeControlsPreference !== undefined ?
                    options.rememberNativeControlsPreference : true,
                controlBarOpacity: options.controlBarOpacity !== undefined
                    ? options.controlBarOpacity
                    : (player.options.controlBarOpacity !== undefined ? player.options.controlBarOpacity : 0.95),
                titleOverlayOpacity: options.titleOverlayOpacity !== undefined
                    ? options.titleOverlayOpacity
                    : (player.options.titleOverlayOpacity !== undefined ? player.options.titleOverlayOpacity : 0.95),
                autoLoadFromData: options.autoLoadFromData !== undefined ? options.autoLoadFromData : true,
                quality: options.quality || 'default',

                enableQualityControl: options.enableQualityControl !== undefined ? options.enableQualityControl : true,
                enableCaptions: options.enableCaptions !== undefined ? options.enableCaptions : true,

                // Channel watermark option (default false - requires API key)
                enableChannelWatermark: options.enableChannelWatermark !== undefined ? options.enableChannelWatermark : false,

                // Auto caption language option
                autoCaptionLanguage: options.autoCaptionLanguage || null, // e.g., 'it', 'en', 'es', 'de', 'fr'

                // Enable or disable click over youtube player
                mouseClick: options.mouseClick !== undefined ? options.mouseClick : false,

                // Show YouTube chapters in the timeline
                showYoutubeChapters: options.showYoutubeChapters !== undefined ? options.showYoutubeChapters : true,

                // Playlist drawer and bottom bar options (bottom bar used when showYouTubeUI is true)
                showPlaylistBar: options.showPlaylistBar !== undefined ? options.showPlaylistBar : true,
                playlistBarHeight: options.playlistBarHeight || 36,

                debug: true,
                ...options
            };

            // Storage key for user preference
            this.storageKey = 'myetv_youtube_native_controls_' + (player.video.id || 'default');

            // Normalize 'auto' to 'default' for YouTube API compatibility
            if (this.options.quality === 'auto') {
                this.options.quality = 'default';
            }
            // Track original user choice for UI display
            this.userQualityChoice = options.quality || 'default';

            this.ytPlayer = null;
            this.isYouTubeReady = false;
            this.videoId = this.options.videoId || null;
            this.playlistId = this.options.playlistId || null;
            this.playlistVideos = [];
            this.playlistItems = [];
            this.currentPlaylistIndex = -1;
            this.playlistLoaded = false;
            this.playlistItemsLoaded = false;
            this.playlistCachePrefix = 'myetv_yt_playlist_';
            this.playlistPrevHandler = null;
            this.playlistNextHandler = null;
            this.playlistBarElement = null;
            this.playlistDrawerElement = null;
            this.playlistDrawerOpen = false;
            this.playlistDrawerBtn = null;
            this.playlistDrawerBtnHandler = null;
            this.availableQualities = [];
            this.currentQuality = 'default';
            this.currentPlayingQuality = null;
            this.availableCaptions = [];
            this.currentCaption = null;
            this.currentTranslation = null;
            this.captionsEnabled = false;
            this.subtitlesMenuCreated = false;
            this.timeUpdateInterval = null;
            this.mouseMoveOverlay = null;
            this.qualityCheckAttempts = 0;
            this.captionCheckAttempts = 0;
            this.liveStreamChecked = false;
            this.captionStateCheckInterval = null;
            this.qualityMonitorInterval = null;
            this.resizeListenerAdded = false;
            // Channel data cache
            this.channelData = null;
            // Chapters cache in localStorage
            this.cacheExpiration = 21600000; // 6 hour in milliseconds
            this.cachePrefix = 'myetv_yt_chapters_'; // prefix for localStorage keys
            //live streaming
            this.isLiveStream = false;
            this.liveCheckInterval = null;
            this.isAtLiveEdge = true; // Track if viewer is at live edge

            // Short auto-loop end detection state
            this.lastPlaybackTime = 0;
            this.wasNearEnd = false;
            this.lastNearEndAt = 0;
            this.nativeEndedFired = false;
            this.shortEndTriggered = false;
            this.suppressNextPauseEvent = false;
            this.suppressPauseTimer = null;
            this.lastSeekTimestamp = 0;

            this.api = player.getPluginAPI();
            if (this.api.player.options.debug) console.log('[YT Plugin] Constructor initialized', this.options);
        }

        // Top 10 most spoken languages for auto-translation
        getTopTranslationLanguages() {
            return [
                { code: 'en', name: 'English' },
                { code: 'es', name: 'Spanish' },
                { code: 'hi', name: 'Hindi' },
                { code: 'ar', name: 'Arabic' },
                { code: 'pt', name: 'Portuguese' },
                { code: 'ru', name: 'Russian' },
                { code: 'zh', name: 'Chinese' },
                { code: 'ja', name: 'Japanese' },
                { code: 'de', name: 'German' },
                { code: 'fr', name: 'French' },
                { code: 'it', name: 'Italian' }
            ];
        }

        setup() {
            if (this.api.player.options.debug) console.log('[YT Plugin] Setup started');
            this.loadYouTubeAPI();
            this.addPlayerMethods();
            this.registerHooks();

            if (this.options.autoLoadFromData) {
                this.autoDetectVideoId();
            }

            if (this.videoId || this.playlistId) {
                this.waitForAPIThenLoad();
            }

            if (this.api.player.options.debug) console.log('[YT Plugin] Setup completed');
        }

        // ===== PLAYLIST HELPERS =====

        isPlaylistMode() {
            return Boolean(this.playlistId);
        }

        getPlaylistVideos() {
            if (this.ytPlayer && typeof this.ytPlayer.getPlaylist === 'function') {
                try {
                    const list = this.ytPlayer.getPlaylist();
                    if (Array.isArray(list) && list.length > 0) {
                        this.playlistVideos = list;
                        this.playlistLoaded = true;
                        return list;
                    }
                } catch (e) {
                    // Ignore API errors while player is initializing
                }
            }
            return this.playlistVideos || [];
        }

        getCurrentPlaylistIndex() {
            if (this.ytPlayer && typeof this.ytPlayer.getPlaylistIndex === 'function') {
                try {
                    const index = this.ytPlayer.getPlaylistIndex();
                    if (typeof index === 'number' && index >= 0) {
                        this.currentPlaylistIndex = index;
                        return index;
                    }
                } catch (e) {
                    // Ignore API errors while player is initializing
                }
            }
            return this.currentPlaylistIndex;
        }

        isLastPlaylistItem() {
            if (!this.isPlaylistMode()) return true;

            const playlist = this.getPlaylistVideos();
            const currentIndex = this.getCurrentPlaylistIndex();

            // If playlist metadata is available, only trigger ended on the last item
            if (Array.isArray(playlist) && playlist.length > 0 && currentIndex >= 0) {
                return currentIndex >= playlist.length - 1;
            }

            // Safe fallback when YouTube does not expose playlist length
            return true;
        }

        nextPlaylistVideo() {
            if (!this.ytPlayer || !this.isPlaylistMode()) return false;

            const playlist = this.getPlaylistVideos();
            const currentIndex = this.getCurrentPlaylistIndex();
            if (playlist.length > 0 && currentIndex >= playlist.length - 1) {
                return false;
            }

            try {
                this.resetEndDetectionState();
                this.lastSeekTimestamp = Date.now();
                this.ytPlayer.nextVideo();
                setTimeout(() => this.updatePlaylistButtonsUI(), 300);
                return true;
            } catch (error) {
                if (this.api.player.options.debug) {
                    console.error('[YT Plugin] Error switching to next playlist video:', error);
                }
                return false;
            }
        }

        previousPlaylistVideo() {
            if (!this.ytPlayer || !this.isPlaylistMode()) return false;

            const playlist = this.getPlaylistVideos();
            const currentIndex = this.getCurrentPlaylistIndex();
            if (playlist.length > 0 && currentIndex <= 0) {
                return false;
            }

            try {
                this.resetEndDetectionState();
                this.lastSeekTimestamp = Date.now();
                this.ytPlayer.previousVideo();
                setTimeout(() => this.updatePlaylistButtonsUI(), 300);
                return true;
            } catch (error) {
                if (this.api.player.options.debug) {
                    console.error('[YT Plugin] Error switching to previous playlist video:', error);
                }
                return false;
            }
        }

        bindPlaylistButtons() {
            const prevBtn = this.api.container?.querySelector('.playlist-prev-btn');
            const nextBtn = this.api.container?.querySelector('.playlist-next-btn');

            if (prevBtn) {
                if (this.playlistPrevHandler) {
                    prevBtn.removeEventListener('click', this.playlistPrevHandler);
                }
                this.playlistPrevHandler = (e) => {
                    e.stopPropagation();
                    this.previousPlaylistVideo();
                };
                prevBtn.addEventListener('click', this.playlistPrevHandler);
            }

            if (nextBtn) {
                if (this.playlistNextHandler) {
                    nextBtn.removeEventListener('click', this.playlistNextHandler);
                }
                this.playlistNextHandler = (e) => {
                    e.stopPropagation();
                    this.nextPlaylistVideo();
                };
                nextBtn.addEventListener('click', this.playlistNextHandler);
            }
        }

        unbindPlaylistButtons() {
            const prevBtn = this.api.container?.querySelector('.playlist-prev-btn');
            const nextBtn = this.api.container?.querySelector('.playlist-next-btn');

            if (prevBtn && this.playlistPrevHandler) {
                prevBtn.removeEventListener('click', this.playlistPrevHandler);
                prevBtn.style.display = 'none';
            }
            if (nextBtn && this.playlistNextHandler) {
                nextBtn.removeEventListener('click', this.playlistNextHandler);
                nextBtn.style.display = 'none';
            }

            this.playlistPrevHandler = null;
            this.playlistNextHandler = null;
        }

        shouldUsePlaylistBottomBar() {
            return Boolean(
                this.isPlaylistMode() &&
                this.options.showPlaylistBar &&
                (this.options.showYouTubeUI || this.nativeControlsActive)
            );
        }

        applyPlaylistLayout() {
            const useBar = this.shouldUsePlaylistBottomBar();
            const barHeight = this.options.playlistBarHeight || 36;
            const containerWidth = this.api.container?.clientWidth || window.innerWidth || 0;
            const drawerWidth = containerWidth > 0 ? Math.min(340, Math.floor(containerWidth * 0.88)) : 340;
            const isDrawerVisible = Boolean(this.playlistDrawerOpen && this.playlistDrawerElement);

            const targetHeight = useBar ? `calc(100% - ${barHeight}px)` : '100%';
            const targetWidth = isDrawerVisible ? `calc(100% - ${drawerWidth}px)` : '100%';

            if (this.ytPlayerContainer) {
                this.ytPlayerContainer.style.setProperty('width', targetWidth, 'important');
                this.ytPlayerContainer.style.setProperty('height', targetHeight, 'important');
                this.ytPlayerContainer.style.setProperty('overflow', 'hidden', 'important');
            }

            if (this.mouseMoveOverlay) {
                this.mouseMoveOverlay.style.width = targetWidth;
                this.mouseMoveOverlay.style.height = targetHeight;
            }

            if (useBar) {
                this.createPlaylistBottomBar();
                if (this.playlistBarElement) {
                    this.playlistBarElement.style.display = 'flex';
                }
            } else if (this.playlistBarElement) {
                this.playlistBarElement.style.display = 'none';
            }

            if (this.playlistDrawerElement) {
                this.playlistDrawerElement.style.width = `${drawerWidth}px`;
                this.playlistDrawerElement.style.bottom = useBar ? `${barHeight}px` : '64px';
            }

            if (this.returnButton) {
                this.returnButton.style.bottom = useBar ? `${barHeight + 6}px` : '8px';
                this.returnButton.style.left = isDrawerVisible ? `calc((100% - ${drawerWidth}px) / 2)` : '50%';
            }
        }

        getCachedPlaylistItems(playlistId) {
            try {
                const key = this.playlistCachePrefix + playlistId;
                const cached = localStorage.getItem(key);
                if (!cached) return null;

                const data = JSON.parse(cached);
                if (Date.now() - data.timestamp >= this.cacheExpiration) {
                    localStorage.removeItem(key);
                    return null;
                }
                return Array.isArray(data.items) ? data.items : null;
            } catch (e) {
                return null;
            }
        }

        setCachedPlaylistItems(playlistId, items) {
            try {
                const key = this.playlistCachePrefix + playlistId;
                localStorage.setItem(key, JSON.stringify({
                    items: items,
                    timestamp: Date.now()
                }));
            } catch (e) {
                // Ignore localStorage quota errors
            }
        }

        async fetchPlaylistItems(playlistId) {
            if (!playlistId) return [];

            const cached = this.getCachedPlaylistItems(playlistId);
            if (cached && cached.length > 0) {
                return cached;
            }

            if (!this.options.apiKey) {
                return [];
            }

            const items = [];
            let pageToken = '';
            let pageCount = 0;
            const maxPages = 3; // Limit to 150 items to protect API quota

            try {
                do {
                    const params = new URLSearchParams({
                        part: 'snippet,contentDetails',
                        maxResults: '50',
                        playlistId: playlistId,
                        key: this.options.apiKey
                    });
                    if (pageToken) {
                        params.set('pageToken', pageToken);
                    }

                    const response = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?${params.toString()}`);
                    if (!response.ok) {
                        break;
                    }

                    const data = await response.json();
                    if (!Array.isArray(data.items)) {
                        break;
                    }

                    data.items.forEach((item, offset) => {
                        const snippet = item.snippet || {};
                        const contentDetails = item.contentDetails || {};
                        const videoId = contentDetails.videoId || snippet.resourceId?.videoId || '';
                        const title = snippet.title || '';
                        const position = typeof snippet.position === 'number' ? snippet.position : (items.length + offset);
                        const thumbs = snippet.thumbnails || {};
                        const thumbnail = thumbs.medium?.url || thumbs.default?.url || (videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : '');
                        const unavailable = title === 'Private video' || title === 'Deleted video';

                        items.push({
                            index: position,
                            videoId: videoId,
                            title: title || `Video ${position + 1}`,
                            channelTitle: snippet.videoOwnerChannelTitle || '',
                            thumbnail: thumbnail,
                            unavailable: unavailable
                        });
                    });

                    pageToken = data.nextPageToken || '';
                    pageCount++;
                } while (pageToken && pageCount < maxPages);

                if (items.length > 0) {
                    this.setCachedPlaylistItems(playlistId, items);
                }
            } catch (error) {
                if (this.api.player.options.debug) {
                    console.warn('[YT Plugin] Failed to fetch playlist items:', error);
                }
            }

            return items;
        }

        buildFallbackPlaylistItems() {
            const ids = this.getPlaylistVideos();
            if (!Array.isArray(ids) || ids.length === 0) return [];

            return ids.map((id, index) => ({
                index: index,
                videoId: id,
                title: `Video ${index + 1}`,
                channelTitle: '',
                thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
                unavailable: false
            }));
        }

        async loadPlaylistItems() {
            if (!this.isPlaylistMode() || this.playlistItemsLoaded) return;

            this.playlistItemsLoaded = true;
            const targetPlaylistId = this.playlistId;
            const apiItems = await this.fetchPlaylistItems(targetPlaylistId);

            // Abort if playlist changed while request was in flight
            if (targetPlaylistId !== this.playlistId) return;

            if (apiItems.length > 0) {
                this.playlistItems = apiItems;
            } else {
                this.playlistItems = this.buildFallbackPlaylistItems();
            }

            this.updatePlaylistBarUI();
            if (this.playlistDrawerOpen) {
                this.renderPlaylistDrawerItems();
            }
        }

        ensurePlaylistItemsFallback() {
            if (!this.isPlaylistMode()) return;
            if (this.playlistItems.length === 0) {
                const fallback = this.buildFallbackPlaylistItems();
                if (fallback.length > 0) {
                    this.playlistItems = fallback;
                    this.updatePlaylistBarUI();
                    if (this.playlistDrawerOpen) {
                        this.renderPlaylistDrawerItems();
                    }
                }
            }
        }

        createPlaylistBottomBar() {
            if (this.playlistBarElement || !this.api.container) return;

            const barHeight = this.options.playlistBarHeight || 36;
            const bar = document.createElement('div');
            bar.className = 'yt-playlist-bar';
            bar.style.cssText = `
                position: absolute;
                left: 0;
                right: 0;
                bottom: 0;
                height: ${barHeight}px;
                background: #141414;
                border-top: 1px solid rgba(255, 255, 255, 0.12);
                color: #fff;
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 0 10px;
                gap: 8px;
                z-index: 25;
                font-family: Arial, sans-serif;
                font-size: 13px;
                box-sizing: border-box;
                user-select: none;
            `;

            const stopPropagation = (e) => e.stopPropagation();
            bar.addEventListener('click', stopPropagation);
            bar.addEventListener('mousedown', stopPropagation);
            bar.addEventListener('touchstart', stopPropagation, { passive: true });

            const btnBaseStyle = `
                background: transparent;
                border: 1px solid rgba(255, 255, 255, 0.18);
                color: #fff;
                height: 26px;
                border-radius: 4px;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                padding: 0 8px;
                font-size: 12px;
                line-height: 1;
            `;

            const navGroup = document.createElement('div');
            navGroup.style.cssText = 'display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0;';

            const prevBtn = document.createElement('button');
            prevBtn.type = 'button';
            prevBtn.className = 'yt-playlist-bar-prev';
            prevBtn.title = 'Previous';
            prevBtn.style.cssText = btnBaseStyle;
            prevBtn.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M3.5 12V4l7 4zm8-8v8l-7-4z"/></svg>';
            prevBtn.addEventListener('click', () => this.previousPlaylistVideo());

            const nextBtn = document.createElement('button');
            nextBtn.type = 'button';
            nextBtn.className = 'yt-playlist-bar-next';
            nextBtn.title = 'Next';
            nextBtn.style.cssText = btnBaseStyle;
            nextBtn.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M12.5 4v8l-7-4zm-8 0v8l7-4z"/></svg>';
            nextBtn.addEventListener('click', () => this.nextPlaylistVideo());

            navGroup.appendChild(prevBtn);
            navGroup.appendChild(nextBtn);

            const toggleBtn = document.createElement('button');
            toggleBtn.type = 'button';
            toggleBtn.className = 'yt-playlist-bar-toggle';
            toggleBtn.style.cssText = `
                ${btnBaseStyle}
                flex: 1;
                min-width: 0;
                justify-content: space-between;
                gap: 8px;
                background: rgba(255, 255, 255, 0.06);
                border-color: rgba(255, 255, 255, 0.14);
                padding: 0 10px;
                text-align: left;
            `;

            const labelWrap = document.createElement('span');
            labelWrap.style.cssText = 'display: inline-flex; align-items: center; gap: 6px; min-width: 0; overflow: hidden;';

            const listIcon = document.createElement('span');
            listIcon.style.cssText = 'display: inline-flex; flex-shrink: 0;';
            listIcon.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M3 10h11v2H3zm0-4h11v2H3zm0 8h7v2H3zm13-1v8l6-4z"/></svg>';

            const titleSpan = document.createElement('span');
            titleSpan.className = 'yt-playlist-bar-title';
            titleSpan.style.cssText = 'overflow: hidden; text-overflow: ellipsis; white-space: nowrap;';
            titleSpan.textContent = 'Playlist';

            labelWrap.appendChild(listIcon);
            labelWrap.appendChild(titleSpan);

            const countSpan = document.createElement('span');
            countSpan.className = 'yt-playlist-bar-count';
            countSpan.style.cssText = 'flex-shrink: 0; opacity: 0.8; font-size: 11px;';

            toggleBtn.appendChild(labelWrap);
            toggleBtn.appendChild(countSpan);
            toggleBtn.addEventListener('click', () => this.togglePlaylistDrawer());

            bar.appendChild(navGroup);
            bar.appendChild(toggleBtn);
            this.api.container.appendChild(bar);
            this.playlistBarElement = bar;
        }

        createPlaylistControlButton() {
            if (!this.api.container) return;

            const shouldShowCustomBtn = this.isPlaylistMode() && !this.options.showYouTubeUI && !this.nativeControlsActive;
            if (!shouldShowCustomBtn) {
                if (this.playlistDrawerBtn) {
                    this.playlistDrawerBtn.style.display = 'none';
                }
                return;
            }

            if (!this.playlistDrawerBtn) {
                const controlsRight = this.api.container.querySelector('.controls-right');
                if (!controlsRight) return;

                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'control-btn yt-playlist-drawer-btn';
                btn.title = 'Playlist';
                btn.style.cssText = 'display: inline-flex; align-items: center; gap: 4px; font-size: 11px;';

                const iconSpan = document.createElement('span');
                iconSpan.style.cssText = 'display: inline-flex; align-items: center;';
                iconSpan.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M3 10h11v2H3zm0-4h11v2H3zm0 8h7v2H3zm13-1v8l6-4z"/></svg>';

                const badgeSpan = document.createElement('span');
                badgeSpan.className = 'yt-playlist-btn-count';
                badgeSpan.textContent = '';

                btn.appendChild(iconSpan);
                btn.appendChild(badgeSpan);

                this.playlistDrawerBtnHandler = (e) => {
                    e.stopPropagation();
                    this.togglePlaylistDrawer();
                };
                btn.addEventListener('click', this.playlistDrawerBtnHandler);

                const nextBtn = controlsRight.querySelector('.playlist-next-btn');
                if (nextBtn && nextBtn.nextSibling) {
                    controlsRight.insertBefore(btn, nextBtn.nextSibling);
                } else {
                    const ytControlsBtn = controlsRight.querySelector('.youtube-controls-btn');
                    const qualityControl = controlsRight.querySelector('.quality-control');
                    const fullscreenBtn = controlsRight.querySelector('.fullscreen-btn');
                    const anchor = ytControlsBtn || qualityControl || fullscreenBtn;
                    if (anchor) {
                        controlsRight.insertBefore(btn, anchor);
                    } else {
                        controlsRight.appendChild(btn);
                    }
                }

                this.playlistDrawerBtn = btn;
            }

            this.playlistDrawerBtn.style.display = 'inline-flex';
            const badgeSpan = this.playlistDrawerBtn.querySelector('.yt-playlist-btn-count');
            if (badgeSpan) {
                const playlist = this.getPlaylistVideos();
                const total = playlist.length || this.playlistItems.length;
                const currentIndex = this.getCurrentPlaylistIndex();
                badgeSpan.textContent = (total > 0 && currentIndex >= 0) ? `${currentIndex + 1}/${total}` : '';
            }
        }

        createPlaylistDrawer() {
            if (this.playlistDrawerElement || !this.api.container) return;

            const drawer = document.createElement('div');
            drawer.className = 'yt-playlist-drawer';
            drawer.style.cssText = `
                position: absolute;
                top: 0;
                right: 0;
                bottom: ${this.shouldUsePlaylistBottomBar() ? (this.options.playlistBarHeight || 36) : 64}px;
                width: min(340px, 88%);
                background: rgba(18, 18, 18, 0.96);
                border-left: 1px solid rgba(255, 255, 255, 0.14);
                color: #fff;
                z-index: 30;
                display: none;
                flex-direction: column;
                box-shadow: -6px 0 24px rgba(0, 0, 0, 0.55);
                font-family: Arial, sans-serif;
            `;

            const stopPropagation = (e) => e.stopPropagation();
            drawer.addEventListener('click', stopPropagation);
            drawer.addEventListener('mousedown', stopPropagation);
            drawer.addEventListener('wheel', stopPropagation, { passive: true });
            drawer.addEventListener('touchstart', stopPropagation, { passive: true });

            const header = document.createElement('div');
            header.style.cssText = `
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 10px 12px;
                border-bottom: 1px solid rgba(255, 255, 255, 0.12);
                flex-shrink: 0;
            `;

            const title = document.createElement('div');
            title.className = 'yt-playlist-drawer-title';
            title.style.cssText = 'font-size: 13px; font-weight: 600;';
            title.textContent = 'Playlist';

            const closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.setAttribute('aria-label', 'Close playlist');
            closeBtn.style.cssText = `
                background: transparent;
                border: none;
                color: #fff;
                font-size: 20px;
                line-height: 1;
                cursor: pointer;
                padding: 0 4px;
            `;
            closeBtn.textContent = '×';
            closeBtn.addEventListener('click', () => this.closePlaylistDrawer());

            header.appendChild(title);
            header.appendChild(closeBtn);

            const list = document.createElement('div');
            list.className = 'yt-playlist-drawer-list';
            list.style.cssText = 'flex: 1; overflow-y: auto; padding: 6px 0;';

            drawer.appendChild(header);
            drawer.appendChild(list);
            this.api.container.appendChild(drawer);
            this.playlistDrawerElement = drawer;
        }

        togglePlaylistDrawer() {
            if (this.playlistDrawerOpen) {
                this.closePlaylistDrawer();
            } else {
                this.openPlaylistDrawer();
            }
        }

        openPlaylistDrawer() {
            if (!this.isPlaylistMode()) return;

            this.createPlaylistDrawer();
            this.ensurePlaylistItemsFallback();
            this.playlistDrawerOpen = true;

            if (this.playlistDrawerElement) {
                this.playlistDrawerElement.style.display = 'flex';
            }
            this.applyPlaylistLayout();
            this.renderPlaylistDrawerItems();

            // Retry API load if still empty
            if (!this.playlistItemsLoaded) {
                this.loadPlaylistItems();
            }
        }

        closePlaylistDrawer() {
            this.playlistDrawerOpen = false;
            if (this.playlistDrawerElement) {
                this.playlistDrawerElement.style.display = 'none';
            }
            this.applyPlaylistLayout();
        }

        renderPlaylistDrawerItems() {
            if (!this.playlistDrawerElement) return;

            const titleEl = this.playlistDrawerElement.querySelector('.yt-playlist-drawer-title');
            const listEl = this.playlistDrawerElement.querySelector('.yt-playlist-drawer-list');
            if (!listEl) return;

            const items = this.playlistItems.length > 0 ? this.playlistItems : this.buildFallbackPlaylistItems();
            const currentIndex = this.getCurrentPlaylistIndex();
            const totalCount = this.getPlaylistVideos().length || items.length;

            if (titleEl) {
                titleEl.textContent = (totalCount > 0 && currentIndex >= 0)
                    ? `Playlist (${currentIndex + 1}/${totalCount})`
                    : (totalCount > 0 ? `Playlist (${totalCount})` : 'Playlist');
            }

            listEl.textContent = '';

            if (items.length === 0) {
                const empty = document.createElement('div');
                empty.style.cssText = 'padding: 16px 14px; font-size: 12px; color: rgba(255,255,255,0.65);';
                empty.textContent = 'No playlist items available.';
                listEl.appendChild(empty);
                return;
            }

            let activeRow = null;

            items.forEach((item) => {
                const isActive = (currentIndex >= 0 && item.index === currentIndex) || (this.videoId && item.videoId === this.videoId && currentIndex < 0);

                const row = document.createElement('div');
                row.style.cssText = `
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    padding: 7px 10px;
                    cursor: ${item.unavailable ? 'not-allowed' : 'pointer'};
                    opacity: ${item.unavailable ? '0.45' : '1'};
                    background: ${isActive ? 'rgba(255, 255, 255, 0.16)' : 'transparent'};
                    border-left: 3px solid ${isActive ? '#ff0000' : 'transparent'};
                    transition: background 0.15s;
                `;

                if (!item.unavailable) {
                    row.addEventListener('mouseenter', () => {
                        if (!isActive) row.style.background = 'rgba(255, 255, 255, 0.08)';
                    });
                    row.addEventListener('mouseleave', () => {
                        if (!isActive) row.style.background = 'transparent';
                    });
                    row.addEventListener('click', () => {
                        if (!this.ytPlayer) return;
                        this.resetEndDetectionState();
                        this.lastSeekTimestamp = Date.now();
                        try {
                            this.ytPlayer.playVideoAt(item.index);
                            this.currentPlaylistIndex = item.index;
                            if (item.videoId) this.videoId = item.videoId;
                            this.updatePlaylistButtonsUI();
                            this.renderPlaylistDrawerItems();
                        } catch (err) {
                            if (this.api.player.options.debug) {
                                console.error('[YT Plugin] Error playing playlist item:', err);
                            }
                        }
                    });
                }

                const num = document.createElement('span');
                num.style.cssText = 'width: 22px; text-align: center; font-size: 11px; color: rgba(255,255,255,0.65); flex-shrink: 0;';
                num.textContent = isActive ? '▶' : String(item.index + 1);
                row.appendChild(num);

                if (item.thumbnail) {
                    const thumb = document.createElement('img');
                    thumb.src = item.thumbnail;
                    thumb.alt = '';
                    thumb.loading = 'lazy';
                    thumb.style.cssText = 'width: 72px; height: 40px; object-fit: cover; border-radius: 3px; flex-shrink: 0; background: #000;';
                    row.appendChild(thumb);
                }

                const info = document.createElement('div');
                info.style.cssText = 'flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px;';

                const itemTitle = document.createElement('div');
                itemTitle.style.cssText = 'font-size: 12px; font-weight: 500; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;';
                itemTitle.textContent = item.title;
                info.appendChild(itemTitle);

                if (item.channelTitle) {
                    const channel = document.createElement('div');
                    channel.style.cssText = 'font-size: 11px; color: rgba(255,255,255,0.6); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;';
                    channel.textContent = item.channelTitle;
                    info.appendChild(channel);
                }

                row.appendChild(info);
                listEl.appendChild(row);

                if (isActive) {
                    activeRow = row;
                }
            });

            if (activeRow) {
                activeRow.scrollIntoView({ block: 'nearest' });
            }
        }

        updatePlaylistBarUI() {
            if (!this.playlistBarElement) return;

            const playlist = this.getPlaylistVideos();
            const total = playlist.length || this.playlistItems.length;
            const currentIndex = this.getCurrentPlaylistIndex();

            const prevBtn = this.playlistBarElement.querySelector('.yt-playlist-bar-prev');
            const nextBtn = this.playlistBarElement.querySelector('.yt-playlist-bar-next');
            const titleEl = this.playlistBarElement.querySelector('.yt-playlist-bar-title');
            const countEl = this.playlistBarElement.querySelector('.yt-playlist-bar-count');

            const canGoPrev = (total > 0 && currentIndex >= 0) ? currentIndex > 0 : true;
            const canGoNext = (total > 0 && currentIndex >= 0) ? currentIndex < total - 1 : true;

            if (prevBtn) {
                prevBtn.disabled = !canGoPrev;
                prevBtn.style.opacity = canGoPrev ? '1' : '0.4';
                prevBtn.style.cursor = canGoPrev ? 'pointer' : 'not-allowed';
            }
            if (nextBtn) {
                nextBtn.disabled = !canGoNext;
                nextBtn.style.opacity = canGoNext ? '1' : '0.4';
                nextBtn.style.cursor = canGoNext ? 'pointer' : 'not-allowed';
            }

            let activeTitle = 'Playlist';
            const currentItem = this.playlistItems.find(it => (currentIndex >= 0 && it.index === currentIndex) || (this.videoId && it.videoId === this.videoId));
            if (currentItem && currentItem.title) {
                activeTitle = currentItem.title;
            } else if (this.ytPlayer && typeof this.ytPlayer.getVideoData === 'function') {
                try {
                    const vd = this.ytPlayer.getVideoData();
                    if (vd && vd.title) activeTitle = vd.title;
                } catch (e) {
                    // Ignore
                }
            }

            if (titleEl) titleEl.textContent = activeTitle;
            if (countEl) {
                countEl.textContent = (total > 0 && currentIndex >= 0)
                    ? `${currentIndex + 1} / ${total} ▲`
                    : (total > 0 ? `${total} ▲` : '▲');
            }
        }

        removePlaylistUI() {
            this.closePlaylistDrawer();

            if (this.playlistBarElement) {
                this.playlistBarElement.remove();
                this.playlistBarElement = null;
            }
            if (this.playlistDrawerElement) {
                this.playlistDrawerElement.remove();
                this.playlistDrawerElement = null;
            }
            if (this.playlistDrawerBtn) {
                if (this.playlistDrawerBtnHandler) {
                    this.playlistDrawerBtn.removeEventListener('click', this.playlistDrawerBtnHandler);
                }
                this.playlistDrawerBtn.remove();
                this.playlistDrawerBtn = null;
                this.playlistDrawerBtnHandler = null;
            }
            if (this.ytPlayerContainer) {
                this.ytPlayerContainer.style.height = '100%';
            }
        }

        updatePlaylistButtonsUI() {
            this.applyPlaylistLayout();
            this.updatePlaylistBarUI();
            this.createPlaylistControlButton();

            const prevBtn = this.api.container?.querySelector('.playlist-prev-btn');
            const nextBtn = this.api.container?.querySelector('.playlist-next-btn');
            if (!prevBtn || !nextBtn) return;

            // Hide custom playlist buttons whenever YouTube native UI is active or not in playlist mode
            if (!this.isPlaylistMode() || this.options.showYouTubeUI || this.nativeControlsActive) {
                prevBtn.style.display = 'none';
                nextBtn.style.display = 'none';
                return;
            }

            prevBtn.style.display = 'flex';
            nextBtn.style.display = 'flex';

            const playlist = this.getPlaylistVideos();
            const currentIndex = this.getCurrentPlaylistIndex();

            const canGoPrev = (playlist.length > 0 && currentIndex >= 0) ? currentIndex > 0 : true;
            const canGoNext = (playlist.length > 0 && currentIndex >= 0) ? currentIndex < playlist.length - 1 : true;

            prevBtn.disabled = !canGoPrev;
            prevBtn.style.opacity = canGoPrev ? '1' : '0.4';
            prevBtn.style.cursor = canGoPrev ? 'pointer' : 'not-allowed';

            nextBtn.disabled = !canGoNext;
            nextBtn.style.opacity = canGoNext ? '1' : '0.4';
            nextBtn.style.cursor = canGoNext ? 'pointer' : 'not-allowed';
        }

        syncCurrentPlaylistVideoData() {
            if (!this.ytPlayer || !this.isPlaylistMode()) return;

            let newVideoId = null;
            try {
                if (typeof this.ytPlayer.getVideoData === 'function') {
                    const data = this.ytPlayer.getVideoData();
                    if (data && data.video_id) {
                        newVideoId = data.video_id;
                    }
                }
            } catch (e) {
                return;
            }

            this.ensurePlaylistItemsFallback();
            const playlist = this.getPlaylistVideos();
            const currentIndex = this.getCurrentPlaylistIndex();

            if (newVideoId && newVideoId !== this.videoId) {
                const previousVideoId = this.videoId;
                this.videoId = newVideoId;
                this.resetEndDetectionState();
                this.qualityCheckAttempts = 0;
                this.captionCheckAttempts = 0;

                // Clear previous video chapters before loading the next video's chapters
                const progressContainer = this.api.container?.querySelector('.progress-container');
                if (progressContainer) {
                    progressContainer.querySelectorAll('.chapter-marker, .chapter-segment, .yt-chapter-tooltip').forEach(el => el.remove());
                }
                this.chapters = [];
                this.stopChapterNameMonitoring();

                if (this.options.apiKey && this.options.showYoutubeChapters) {
                    this.fetchVideoChapters(this.videoId).then(chapters => {
                        if (chapters) {
                            this.displayChaptersOnProgressBar(chapters);
                        }
                    });
                }

                if (this.options.enableChannelWatermark) {
                    this.updatePlayerWatermark();
                }

                this.api.triggerEvent('playlistchange', {
                    playlistId: this.playlistId,
                    fromVideoId: previousVideoId,
                    toVideoId: newVideoId,
                    toIndex: currentIndex,
                    totalVideos: playlist.length
                });
            }

            this.updatePlaylistButtonsUI();
            if (this.playlistDrawerOpen) {
                this.renderPlaylistDrawerItems();
            }
        }

        /**
         * Fetch YouTube channel information using YouTube Data API v3
         */
        async fetchChannelInfo(videoId) {
            if (!this.options.apiKey || !videoId) {
                if (this.api.player.options.debug) {
                    console.warn('[YT Plugin] API Key and video ID required to fetch channel information');
                }
                return null;
            }

            try {
                const videoUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${videoId}&key=${this.options.apiKey}`;
                const videoResponse = await fetch(videoUrl);
                const videoData = await videoResponse.json();

                if (!videoData.items || videoData.items.length === 0) {
                    if (this.api.player.options.debug) {
                        console.warn('[YT Plugin] Video not found');
                    }
                    return null;
                }

                const channelId = videoData.items[0].snippet.channelId;
                const channelTitle = videoData.items[0].snippet.channelTitle;

                const channelUrl = `https://www.googleapis.com/youtube/v3/channels?part=snippet&id=${channelId}&key=${this.options.apiKey}`;
                const channelResponse = await fetch(channelUrl);
                const channelData = await channelResponse.json();

                if (!channelData.items || channelData.items.length === 0) {
                    if (this.api.player.options.debug) {
                        console.warn('[YT Plugin] Channel not found');
                    }
                    return null;
                }

                const channel = channelData.items[0].snippet;

                const channelInfo = {
                    channelId: channelId,
                    channelTitle: channelTitle,
                    channelUrl: `https://www.youtube.com/channel/${channelId}`,
                    thumbnailUrl: channel.thumbnails.high?.url || channel.thumbnails.default?.url || null
                };

                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Channel info fetched', channelInfo);
                }

                return channelInfo;

            } catch (error) {
                if (this.api.player.options.debug) {
                    console.error('[YT Plugin] Error fetching channel info', error);
                }
                return null;
            }
        }

        /**
         * Update main player watermark options with channel data
         */
        async updatePlayerWatermark() {
            // Don't create watermark when YouTube native UI is active
            if (this.options.showYouTubeUI) {
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Skipping watermark - YouTube UI active');
                }
                return;
            }

            if (!this.options.enableChannelWatermark || !this.videoId) {
                return;
            }

            this.channelData = await this.fetchChannelInfo(this.videoId);

            if (!this.channelData) {
                return;
            }

            if (this.api.player.options) {
                this.api.player.options.watermarkUrl = this.channelData.thumbnailUrl;
                this.api.player.options.watermarkLink = this.channelData.channelUrl;
                this.api.player.options.watermarkTitle = this.channelData.channelTitle;

                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Player watermark options updated', {
                        watermarkUrl: this.api.player.options.watermarkUrl,
                        watermarkLink: this.api.player.options.watermarkLink,
                        watermarkTitle: this.api.player.options.watermarkTitle
                    });
                }

                if (this.api.player.initializeWatermark) {
                    this.api.player.initializeWatermark();

                    // Wait for watermark to be in DOM and apply circular style
                    this.applyCircularWatermark();
                }
            }
        }

        applyCircularWatermark() {
            let attempts = 0;
            const maxAttempts = 20;

            const checkAndApply = () => {
                attempts++;

                // Try all possible selectors for watermark elements
                const watermarkSelectors = [
                    '.watermark',
                    '.watermark-image',
                    '.watermark img',
                    '.watermark a',
                    '.watermark-link',
                    '[class*="watermark"]',
                    'img[src*="' + (this.channelData?.thumbnailUrl || '') + '"]'
                ];

                let found = false;

                watermarkSelectors.forEach(selector => {
                    try {
                        const elements = this.api.container.querySelectorAll(selector);
                        if (elements.length > 0) {
                            elements.forEach(el => {
                                el.style.borderRadius = '50%';
                                el.style.overflow = 'hidden';
                                found = true;

                                if (this.api.player.options.debug) {
                                    console.log('[YT Plugin] Applied circular style to:', selector, el);
                                }
                            });
                        }
                    } catch (e) {
                        // Selector might not be valid, skip it
                    }
                });

                if (!found && attempts < maxAttempts) {
                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin] Watermark not found yet, retry', attempts + '/' + maxAttempts);
                    }
                    setTimeout(checkAndApply, 200);
                } else if (found) {
                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin]  Watermark made circular successfully');
                    }
                } else {
                    if (this.api.player.options.debug) {
                        console.warn('[YT Plugin] Could not find watermark element after', maxAttempts, 'attempts');
                    }
                }
            };

            // Start checking
            setTimeout(checkAndApply, 100);
        }

        /**
         * Get user preference for native controls from localStorage
         */
        getUserNativeControlsPreference() {
            if (!this.options.rememberNativeControlsPreference) {
                return false;
            }

            try {
                const stored = localStorage.getItem(this.storageKey);
                return stored === 'true';
            } catch (e) {
                if (this.api.player.options.debug) {
                    console.warn('[YT Plugin] Could not read localStorage:', e);
                }
                return false;
            }
        }

        /**
         * Save user preference for native controls to localStorage
         */
        saveUserNativeControlsPreference(showNative) {
            if (!this.options.rememberNativeControlsPreference) {
                return;
            }

            try {
                localStorage.setItem(this.storageKey, showNative.toString());

                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Saved user preference:', showNative);
                }
            } catch (e) {
                if (this.api.player.options.debug) {
                    console.warn('[YT Plugin] Could not write to localStorage:', e);
                }
            }
        }

        /**
         * Set auto caption language on player initialization
         */
        setAutoCaptionLanguage() {
            if (!this.options.autoCaptionLanguage || !this.ytPlayer) return;

            try {
                if (this.api.player.options.debug) {
                    console.log('YT Plugin: Setting auto caption language to', this.options.autoCaptionLanguage);
                }

                this.ytPlayer.setOption('captions', 'reload', true);
                this.ytPlayer.loadModule('captions');
                this.ytPlayer.setOption('captions', 'track', {
                    translationLanguage: { languageCode: this.options.autoCaptionLanguage }
                });

                this.captionsEnabled = true;
                this.currentTranslation = this.options.autoCaptionLanguage;

                const subtitlesBtn = this.api.container.querySelector('.subtitles-btn');
                if (subtitlesBtn) {
                    subtitlesBtn.classList.add('active');
                }

                // update menu selection after a short delay
                setTimeout(() => {
                    this.updateMenuSelection(`translate-${this.options.autoCaptionLanguage}`);
                }, 500);

                if (this.api.player.options.debug) {
                    console.log('YT Plugin: Auto caption language set successfully');
                }
            } catch (error) {
                if (this.api.player.options.debug) {
                    console.error('YT Plugin: Error setting auto caption language', error);
                }
            }
        }

        // Helper: update menu selection highlight
        updateMenuHeight() {
            const menu = this.api.container.querySelector('.settings-menu');
            if (!menu) return;

            const settingsBtn = this.api.container.querySelector('.settings-btn');
            const containerRect = this.api.container.getBoundingClientRect();
            const btnRect = settingsBtn.getBoundingClientRect();

            // space from top of container to settings button
            const distanceFromTop = btnRect.top - containerRect.top;

            // Max height = distance from top - 30px padding
            const maxHeight = Math.max(150, distanceFromTop - 30);

            menu.style.maxHeight = `${maxHeight}px !important`;
            menu.style.overflowY = 'scroll !important';
        }

        /**
         * Handle responsive layout for mobile settings
         */
        handleResponsiveLayout() {
            const containerWidth = this.api.container.offsetWidth;
            const pipBtn = this.api.container.querySelector('.pip-btn');
            const subtitlesBtn = this.api.container.querySelector('.subtitles-btn');
            const settingsMenu = this.api.container.querySelector('.settings-menu');

            // ALWAYS hide PiP for YouTube
            if (pipBtn) {
                pipBtn.style.display = 'none';
            }

            // Keep playlist buttons synchronized with UI visibility mode
            this.updatePlaylistButtonsUI();

            // Add max-height and scroll to settings menu on mobile
            if (settingsMenu) {
                const playerHeight = this.api.container.offsetHeight;
                const settingsBtn = this.api.container.querySelector('.settings-btn');
                const settingsBtnRect = settingsBtn.getBoundingClientRect();
                const containerRect = this.api.container.getBoundingClientRect();

                // Calculate distance from top of container to settings button
                const distanceFromTop = settingsBtnRect.top - containerRect.top;

                const maxMenuHeight = Math.min(300, playerHeight * 0.5);
            }

            // Hide subtitles button
            if (subtitlesBtn) {
                subtitlesBtn.style.display = 'none';
            }

            // Remove ONLY the original player speed (not YouTube speed)
            if (settingsMenu) {
                // Find and remove ONLY options with data-action="speed" or "speed-expand"
                // that are NOT inside .yt-speed-wrapper
                const speedOptions = settingsMenu.querySelectorAll('[data-action="speed"], [data-action="speed_expand"]');

                speedOptions.forEach(option => {
                    // Check if this option is NOT inside YouTube speed wrapper
                    if (!option.closest('.yt-speed-wrapper')) {
                        // It's the original player speed - remove it
                        const wrapper = option.closest('.settings-expandable-wrapper');
                        if (wrapper) {
                            wrapper.remove(); // Remove the whole wrapper
                        } else {
                            option.remove(); // Remove just the option
                        }

                        if (this.api.player.options.debug) {
                            console.log('YT Plugin: Removed original player speed option');
                        }
                    }
                });
            }

            // Add subtitles option to settings menu
            if (settingsMenu) {
                let subtitlesWrapper = settingsMenu.querySelector('.yt-subtitles-wrapper');

                if (!subtitlesWrapper) {
                    // Get i18n text
                    let subtitlesText = 'Subtitles';
                    if (this.api.player && this.api.player.t) {
                        subtitlesText = this.api.player.t('subtitles');
                    } else if (this.player && this.player.t) {
                        subtitlesText = this.player.t('subtitles');
                    }

                    // Create wrapper
                    subtitlesWrapper = document.createElement('div');
                    subtitlesWrapper.className = 'yt-subtitles-wrapper';
                    subtitlesWrapper.style.cssText = 'position: relative; display: block;';

                    // Create trigger
                    const trigger = document.createElement('div');
                    trigger.className = 'quality-option';
                    trigger.textContent = subtitlesText;

                    // Add arrow indicator
                    const arrow = document.createElement('span');
                    arrow.textContent = ' ▼';
                    arrow.style.cssText = 'font-size: 8px; transition: transform 0.2s;';
                    trigger.appendChild(arrow);

                    // Container for expanded options
                    const optionsContainer = document.createElement('div');
                    optionsContainer.className = 'yt-subtitles-options';
                    optionsContainer.style.cssText = `
                display: none;
                padding-left: 15px;
                margin-top: 4px;
            `;

                    // Function to rebuild options from main menu
                    const rebuildOptions = () => {
                        const mainSubtitlesMenu = this.api.container.querySelector('.subtitles-menu');
                        if (!mainSubtitlesMenu) return;

                        // Clone all options from main menu
                        optionsContainer.innerHTML = '';
                        const options = mainSubtitlesMenu.querySelectorAll('.subtitles-option');

                        options.forEach(option => {
                            const clonedOption = option.cloneNode(true);
                            clonedOption.style.cssText = `
                        padding: 6px 12px;
                        cursor: pointer;
                        color: white;
                        white-space: normal;
                        word-wrap: break-word;
                        opacity: 0.8;
                        transition: opacity 0.2s;
                    `;

                            // Highlight selected option
                            if (option.classList.contains('selected')) {
                                clonedOption.style.opacity = '1';
                                clonedOption.style.fontWeight = 'bold';
                            }

                            // Hover effect
                            clonedOption.addEventListener('mouseenter', () => {
                                clonedOption.style.opacity = '1';
                            });
                            clonedOption.addEventListener('mouseleave', () => {
                                if (!option.classList.contains('selected')) {
                                    clonedOption.style.opacity = '0.8';
                                }
                            });

                            // Add click handler
                            clonedOption.addEventListener('click', (e) => {
                                e.stopPropagation();

                                // Trigger click on original option
                                option.click();

                                // Rebuild to update selection
                                setTimeout(() => {
                                    rebuildOptions();
                                }, 50);
                            });

                            optionsContainer.appendChild(clonedOption);
                        });
                    };

                    // Toggle expanded/collapsed state
                    let isExpanded = false;
                    trigger.addEventListener('click', (e) => {
                        e.stopPropagation();
                        isExpanded = !isExpanded;

                        if (isExpanded) {
                            rebuildOptions();
                            optionsContainer.style.display = 'block';
                            arrow.style.transform = 'rotate(180deg)';

                            setTimeout(() => this.updateMenuHeight(), 10);
                        } else {
                            optionsContainer.style.display = 'none';
                            arrow.style.transform = 'rotate(0deg)';

                            setTimeout(() => this.updateMenuHeight(), 10);
                        }
                    });

                    // Assemble
                    subtitlesWrapper.appendChild(trigger);
                    subtitlesWrapper.appendChild(optionsContainer);
                    settingsMenu.insertBefore(subtitlesWrapper, settingsMenu.firstChild);
                }

                // Add speed option to settings menu
                let speedWrapper = settingsMenu.querySelector('.yt-speed-wrapper');

                if (!speedWrapper) {
                    // Get i18n text - use 'playback_speed' key
                    let speedText = 'Playback speed';
                    if (this.api.player && this.api.player.t) {
                        speedText = this.api.player.t('playback_speed');
                    } else if (this.player && this.player.t) {
                        speedText = this.player.t('playback_speed');
                    }

                    // Create wrapper
                    speedWrapper = document.createElement('div');
                    speedWrapper.className = 'yt-speed-wrapper';
                    speedWrapper.style.cssText = 'position: relative; display: block;';

                    // Create trigger
                    const trigger = document.createElement('div');
                    trigger.className = 'quality-option';

                    // Get current speed
                    const getCurrentSpeed = () => {
                        if (this.ytPlayer && this.ytPlayer.getPlaybackRate) {
                            return this.ytPlayer.getPlaybackRate();
                        }
                        return 1;
                    };

                    trigger.textContent = `${speedText}: ${getCurrentSpeed()}x`;

                    // Add arrow indicator
                    const arrow = document.createElement('span');
                    arrow.textContent = ' ▼';
                    arrow.style.cssText = 'font-size: 8px; transition: transform 0.2s;';
                    trigger.appendChild(arrow);

                    // Container for expanded options
                    const optionsContainer = document.createElement('div');
                    optionsContainer.className = 'yt-speed-options';
                    optionsContainer.style.cssText = `
                display: none;
                padding-left: 15px;
                margin-top: 4px;
            `;

                    // Available speeds
                    const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

                    // Function to rebuild options
                    const rebuildOptions = () => {
                        optionsContainer.innerHTML = '';
                        const currentSpeed = getCurrentSpeed();

                        speeds.forEach(speed => {
                            const option = document.createElement('div');
                            option.style.cssText = `
                        padding: 6px 12px;
                        cursor: pointer;
                        color: white;
                        white-space: normal;
                        word-wrap: break-word;
                        opacity: 0.8;
                        transition: opacity 0.2s;
                    `;
                            option.textContent = `${speed}x`;

                            // Highlight selected option
                            if (Math.abs(speed - currentSpeed) < 0.01) {
                                option.style.opacity = '1';
                                option.style.fontWeight = 'bold';
                            }

                            // Hover effect
                            option.addEventListener('mouseenter', () => {
                                option.style.opacity = '1';
                            });
                            option.addEventListener('mouseleave', () => {
                                if (Math.abs(speed - getCurrentSpeed()) >= 0.01) {
                                    option.style.opacity = '0.8';
                                }
                            });

                            // Add click handler
                            option.addEventListener('click', (e) => {
                                e.stopPropagation();

                                if (this.ytPlayer && this.ytPlayer.setPlaybackRate) {
                                    this.ytPlayer.setPlaybackRate(speed);
                                }

                                // Update trigger text
                                trigger.childNodes[0].textContent = `${speedText}: ${speed}x`;

                                // Rebuild to update selection
                                setTimeout(() => {
                                    rebuildOptions();
                                }, 50);
                            });

                            optionsContainer.appendChild(option);
                        });
                    };

                    // Toggle expanded/collapsed state
                    let isExpanded = false;
                    trigger.addEventListener('click', (e) => {
                        e.stopPropagation();

                        isExpanded = !isExpanded;

                        if (isExpanded) {
                            rebuildOptions();
                            optionsContainer.style.display = 'block';
                            arrow.style.transform = 'rotate(180deg)';
                            setTimeout(() => this.updateMenuHeight(), 10);
                        } else {
                            optionsContainer.style.display = 'none';
                            arrow.style.transform = 'rotate(0deg)';
                            setTimeout(() => this.updateMenuHeight(), 10);
                        }
                    });

                    // Assemble
                    speedWrapper.appendChild(trigger);
                    speedWrapper.appendChild(optionsContainer);

                    // Insert after subtitles wrapper
                    const subtitlesWrapper = settingsMenu.querySelector('.yt-subtitles-wrapper');
                    if (subtitlesWrapper) {
                        subtitlesWrapper.insertAdjacentElement('afterend', speedWrapper);
                    } else {
                        settingsMenu.insertBefore(speedWrapper, settingsMenu.firstChild);
                    }
                }
            }
        }

        hidePipFromSettingsMenuOnly() {
            const settingsMenu = this.api.container.querySelector('.settings-menu');
            if (!settingsMenu) return;

            // Use MutationObserver to watch when options are added to settings menu
            if (!this.pipObserver) {
                this.pipObserver = new MutationObserver(() => {
                    const allOptions = settingsMenu.children;

                    for (let i = 0; i < allOptions.length; i++) {
                        const option = allOptions[i];

                        // Skip our subtitles wrapper
                        if (option.classList.contains('yt-subtitles-wrapper')) continue;

                        const text = option.textContent.trim().toLowerCase();

                        // Check if it's the PiP option
                        if (text.includes('picture') || text === 'pip' || text.includes('in picture')) {
                            option.style.display = 'none';
                        }
                    }
                });

                // Start observing
                this.pipObserver.observe(settingsMenu, {
                    childList: true,
                    subtree: true
                });
            }
        }

        addPlayerMethods() {
            this.player.loadYouTubeVideo = (videoId, options = {}) => this.loadVideo(videoId, options);
            this.player.loadYouTubePlaylist = (playlistId, options = {}) => this.loadPlaylist(playlistId, options);
            this.player.getYouTubeVideoId = () => this.videoId;
            this.player.getYouTubePlaylistId = () => this.playlistId;
            this.player.isYouTubeActive = () => this.ytPlayer !== null;
            this.player.isYouTubePlaylistActive = () => this.isPlaylistMode();
            this.player.getYouTubePlaylist = () => this.getPlaylistVideos();
            this.player.getYouTubePlaylistIndex = () => this.getCurrentPlaylistIndex();
            this.player.nextYouTubeVideo = () => this.nextPlaylistVideo();
            this.player.prevYouTubeVideo = () => this.previousPlaylistVideo();
            this.player.getYouTubeQualities = () => this.getAvailableQualities();
            this.player.setYouTubeQuality = (quality) => this.setQuality(quality);
            this.player.getYouTubeCurrentQuality = () => this.getCurrentQuality();
            this.player.getYouTubeCaptions = () => this.getAvailableCaptions();
            this.player.setYouTubeCaptions = (trackIndex) => this.setCaptions(trackIndex);
            this.player.toggleYouTubeCaptions = () => this.toggleCaptions();
        }

        registerHooks() {
            this.api.registerHook('beforePlay', (data) => {
                this.checkForYouTubeUrl();
            });
        }

        autoDetectVideoId() {
            const dataVideoId = this.api.video.getAttribute('data-video-id');
            const dataPlaylistId = this.api.video.getAttribute('data-playlist-id');
            const dataVideoType = this.api.video.getAttribute('data-video-type');

            if (dataVideoType === 'youtube' && (dataVideoId || dataPlaylistId)) {
                if (dataVideoId) this.videoId = dataVideoId;
                if (dataPlaylistId) this.playlistId = dataPlaylistId;
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Detected from data attributes:', { videoId: this.videoId, playlistId: this.playlistId });
                }
                return;
            }

            const src = this.api.video.src || this.api.video.currentSrc;
            if (src) {
                const extractedId = this.extractYouTubeVideoId(src);
                const extractedPlaylistId = this.extractYouTubePlaylistId(src);
                if (extractedId || extractedPlaylistId) {
                    if (extractedId) this.videoId = extractedId;
                    if (extractedPlaylistId) this.playlistId = extractedPlaylistId;
                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin] Detected from src:', { videoId: this.videoId, playlistId: this.playlistId });
                    }
                    return;
                }
            }

            const sources = this.api.video.querySelectorAll('source');
            for (const source of sources) {
                const sourceSrc = source.getAttribute('src');
                const sourceType = source.getAttribute('type');
                if (sourceType === 'video/youtube' || sourceType === 'video/x-youtube') {
                    const extractedId = this.extractYouTubeVideoId(sourceSrc);
                    const extractedPlaylistId = this.extractYouTubePlaylistId(sourceSrc);
                    if (extractedId || extractedPlaylistId) {
                        if (extractedId) this.videoId = extractedId;
                        if (extractedPlaylistId) this.playlistId = extractedPlaylistId;
                        if (this.api.player.options.debug) {
                            console.log('[YT Plugin] Detected from source:', { videoId: this.videoId, playlistId: this.playlistId });
                        }
                        return;
                    }
                }
            }
        }

        waitForAPIThenLoad() {
            if (this.api.player.options.debug) console.log('[YT Plugin] Waiting for API...');

            const checkAndLoad = () => {
                if (window.YT && window.YT.Player && typeof window.YT.Player === 'function') {
                    // API is ready
                    this.isYouTubeReady = true;
                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin] API confirmed ready, loading YouTube media', {
                            videoId: this.videoId,
                            playlistId: this.playlistId
                        });
                    }
                    this.loadVideo(this.videoId, { playlistId: this.playlistId });
                } else {
                    // API not ready yet, check again
                    if (this.api.player.options.debug) console.log('[YT Plugin] API not ready, retrying in 100ms...');
                    setTimeout(checkAndLoad, 100);
                }
            };

            checkAndLoad();
        }

        loadYouTubeAPI() {
            if (window.YT && window.YT.Player) {
                this.isYouTubeReady = true;
                if (this.api.player.options.debug) console.log('[YT Plugin] YouTube API already loaded');
                return;
            }

            const tag = document.createElement('script');
            tag.src = 'https://www.youtube.com/iframe_api';
            const firstScriptTag = document.getElementsByTagName('script')[0];
            firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);

            window.onYouTubeIframeAPIReady = () => {
                this.isYouTubeReady = true;
                if (this.api.player.options.debug) console.log('[YT Plugin] YouTube API loaded and ready');
                this.api.triggerEvent('youtubeplugin:ready', {});
            };
        }

        checkForYouTubeUrl() {
            const src = this.api.video.src || this.api.video.currentSrc;
            const videoId = this.extractYouTubeVideoId(src);
            const playlistId = this.extractYouTubePlaylistId(src);

            if ((videoId && videoId !== this.videoId) || (playlistId && playlistId !== this.playlistId)) {
                this.loadVideo(videoId || null, { playlistId: playlistId || null });
                return true;
            }
            return false;
        }

        extractYouTubeVideoId(url) {
            if (!url) return null;
            url = url.trim();

            const patterns = [
                /[?&]v=([^&\n?#]+)/,
                /(?:youtu\.be\/(?:live\/)?)([^&\n?#\/]+)/,
                /(?:youtube\.com\/embed\/)([^&\n?#\/]+)/,
                /(?:youtube\.com\/shorts\/)([^&\n?#\/]+)/,
                /(?:youtube\.com\/live\/)([^&\n?#\/]+)/,
                /(?:youtube\.com\/v\/)([^&\n?#\/]+)/,
                /^([a-zA-Z0-9_-]{11})$/
            ];

            for (const pattern of patterns) {
                const match = url.match(pattern);
                if (match && match[1] && match[1].toLowerCase() !== 'videoseries') return match[1];
            }
            return null;
        }

        extractYouTubePlaylistId(url) {
            if (!url) return null;
            url = url.trim();

            const patterns = [
                /[?&]list=([^&\n?#]+)/,
                /(?:youtube\.com\/playlist\/)([a-zA-Z0-9_-]+)/
            ];

            for (const pattern of patterns) {
                const match = url.match(pattern);
                if (match && match[1]) return match[1];
            }
            return null;
        }

        /**
         * Reset Short auto-loop end detection tracking state
         */
        resetEndDetectionState() {
            this.lastPlaybackTime = 0;
            this.wasNearEnd = false;
            this.lastNearEndAt = 0;
            this.nativeEndedFired = false;
            this.shortEndTriggered = false;
            this.suppressNextPauseEvent = false;
            if (this.suppressPauseTimer) {
                clearTimeout(this.suppressPauseTimer);
                this.suppressPauseTimer = null;
            }
        }

        /**
         * Detect whether a YouTube Short wrapped back to 0 instead of firing YT.PlayerState.ENDED
         * @param {number} currentTime - Current playback position in seconds
         * @param {number} duration - Total video duration in seconds
         */
        checkShortAutoLoopEnd(currentTime, duration) {
            if (!this.ytPlayer || this.isLiveStream) return;
            if (this.isPlaylistMode() && !this.isLastPlaylistItem()) return;
            if (this.api.player.options.loop) return;
            if (this.nativeEndedFired || this.shortEndTriggered) return;
            if (typeof currentTime !== 'number' || typeof duration !== 'number' || duration <= 0) return;

            // Ignore transitions shortly after a manual or programmatic seek/restart
            if (Date.now() - this.lastSeekTimestamp < 1000) {
                this.wasNearEnd = false;
                this.lastPlaybackTime = currentTime;
                return;
            }

            const playbackRate = (typeof this.ytPlayer.getPlaybackRate === 'function' ? this.ytPlayer.getPlaybackRate() : 1) || 1;
            const nearEndWindow = Math.min(Math.max(1.2, 0.75 * playbackRate), duration * 0.35);
            const restartThreshold = Math.min(1.0, duration * 0.4);

            // Mark when playback enters the end window of the video
            if (currentTime >= duration - nearEndWindow) {
                this.wasNearEnd = true;
                this.lastNearEndAt = Date.now();
            }

            // Detect wrap-around from the end of the video back to the start
            const recentlyNearEnd = this.wasNearEnd && (Date.now() - this.lastNearEndAt < 4000);
            if (recentlyNearEnd && currentTime < restartThreshold && this.lastPlaybackTime >= duration - nearEndWindow) {
                this.triggerSimulatedEnded(duration);
                return;
            }

            // Clear near-end flag if playback is back inside the main body of the video
            if (currentTime >= restartThreshold && currentTime < duration - nearEndWindow) {
                this.wasNearEnd = false;
            }

            this.lastPlaybackTime = currentTime;
        }

        /**
         * Simulate standard player 'ended' event when a YouTube Short auto-loops
         * @param {number} duration - Total video duration in seconds
         */
        triggerSimulatedEnded(duration) {
            if (this.shortEndTriggered || this.nativeEndedFired) return;

            this.shortEndTriggered = true;
            this.wasNearEnd = false;

            if (this.api.player.options.debug) {
                console.log('[YT Plugin] Short auto-loop detected - simulating normal ended event');
            }

            // Pause YouTube player to stop infinite native Short looping,
            // while suppressing the resulting programmatic PAUSED state event
            this.suppressNextPauseEvent = true;
            if (this.suppressPauseTimer) {
                clearTimeout(this.suppressPauseTimer);
            }
            this.suppressPauseTimer = setTimeout(() => {
                this.suppressNextPauseEvent = false;
                this.suppressPauseTimer = null;
            }, 1500);

            try {
                if (this.ytPlayer && typeof this.ytPlayer.pauseVideo === 'function') {
                    this.ytPlayer.pauseVideo();
                }
            } catch (error) {
                if (this.api.player.options.debug) {
                    console.warn('[YT Plugin] Error pausing Short on simulated end:', error);
                }
            }

            // Update play/pause icons to match normal ENDED behavior
            const playIcon = this.api.container.querySelector('.play-icon');
            const pauseIcon = this.api.container.querySelector('.pause-icon');
            if (playIcon && pauseIcon) {
                playIcon.classList.remove('hidden');
                pauseIcon.classList.add('hidden');
            }

            // Snap progress bar to 100% on completion
            if (this.api.player.progressFilled) {
                this.api.player.progressFilled.style.width = '100%';
            }
            if (this.api.player.progressHandle) {
                this.api.player.progressHandle.style.left = '100%';
            }

            // Show custom controls if native YouTube UI is not active
            if (!this.options.showYouTubeUI && !this.nativeControlsActive && this.api.player.showControlsNow) {
                this.api.player.showControlsNow();
            }

            // Trigger main player 'ended' event identically to normal video completion
            this.api.triggerEvent('ended', {
                currentTime: duration,
                duration: duration,
                playlistInfo: typeof this.api.player.getPlaylistInfo === 'function'
                    ? this.api.player.getPlaylistInfo()
                    : undefined
            });
        }

        loadPlaylist(playlistId, options = {}) {
            if (!playlistId) {
                if (this.api.player.options.debug) console.error('[YT Plugin] No playlist ID provided');
                return;
            }
            this.loadVideo(options.videoId || null, { ...options, playlistId });
        }

        loadVideo(videoId, options = {}) {
            if (options.playlistId !== undefined) {
                this.playlistId = options.playlistId || null;
            }

            const normalizedVideoId = videoId ? String(videoId).trim() : null;
            const normalizedPlaylistId = this.playlistId ? String(this.playlistId).trim() : null;

            if (!normalizedVideoId && !normalizedPlaylistId) {
                if (this.api.player.options.debug) console.error('[YT Plugin] No video ID or playlist ID provided');
                return;
            }

            if (!this.isYouTubeReady) {
                if (this.api.player.options.debug) console.log('[YT Plugin] Waiting for API...');
                setTimeout(() => this.loadVideo(normalizedVideoId, options), 100);
                return;
            }

            if (this.api.player.options.debug) {
                console.log('[YT Plugin] Loading YouTube media:', {
                    videoId: normalizedVideoId,
                    playlistId: normalizedPlaylistId
                });
            }

            this.videoId = normalizedVideoId;
            this.playlistId = normalizedPlaylistId;
            this.playlistVideos = [];
            this.playlistItems = [];
            this.currentPlaylistIndex = -1;
            this.playlistLoaded = false;
            this.playlistItemsLoaded = false;
            this.closePlaylistDrawer();
            this.qualityCheckAttempts = 0;
            this.captionCheckAttempts = 0;
            this.subtitlesMenuCreated = false;
            this.lastSeekTimestamp = 0;
            this.resetEndDetectionState();

            this.api.video.style.pointerEvents = 'none';

            this.hidePosterOverlay();
            this.hideInitialLoading();
            this.hideLoadingOverlay();

            if (!this.ytPlayerContainer) {
                this.ytPlayerContainer = document.createElement('div');
                this.ytPlayerContainer.id = 'yt-player-wrapper-' + Date.now();
                this.ytPlayerContainer.className = 'yt-player-container';
                this.ytPlayerContainer.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;z-index:2;overflow:hidden;background:#000;';
                // Ensure controls are above YouTube player
                if (this.api.controls) {
                    this.api.controls.style.zIndex = '10';
                    this.api.controls.style.pointerEvents = 'auto';
                }

                this.api.container.insertBefore(this.ytPlayerContainer, this.api.controls);
            } else {
                this.ytPlayerContainer.style.visibility = 'visible';
                this.ytPlayerContainer.style.opacity = '1';
            }

            this.createMouseMoveOverlay();

            if (this.ytPlayer) {
                this.ytPlayer.destroy();
            }

            // Create a dedicated inner mount node so YT.Player replaces it instead of ytPlayerContainer
            this.ytPlayerContainer.innerHTML = '';
            this.ytPlayerMount = document.createElement('div');
            this.ytPlayerMount.id = 'yt-player-' + Date.now();
            this.ytPlayerMount.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;';
            this.ytPlayerContainer.appendChild(this.ytPlayerMount);

            // Apply playlist layout immediately before iframe renders to prevent overlap flashes
            this.applyPlaylistLayout();

            const playerVars = {
                autoplay: this.options.autoplay ? 1 : 0,
                controls: 1,
                fs: this.options.showYouTubeUI ? 1 : 0,
                disablekb: 1,
                modestbranding: 1,
                rel: 0,
                cc_load_policy: 1,
                cc_lang_pref: this.options.autoCaptionLanguage || 'en',
                hl: this.options.autoCaptionLanguage || 'en',
                iv_load_policy: 3,
                showinfo: 0,
                ...options.playerVars
            };

            if (this.playlistId) {
                playerVars.listType = 'playlist';
                playerVars.list = this.playlistId;
            }

            if (this.api.player.options.debug) console.log('[YT Plugin] Player vars:', playerVars);

            // Prepare player configuration
            const playerConfig = {
                playerVars: playerVars,
                events: {
                    'onReady': (e) => this.onPlayerReady(e),
                    'onStateChange': (e) => this.onPlayerStateChange(e),
                    'onPlaybackQualityChange': (e) => this.onPlaybackQualityChange(e),
                    'onError': (e) => this.onPlayerError(e),
                    'onApiChange': (e) => this.onApiChange(e)
                }
            };

            // Omit videoId when loading a playlist-only URL so YouTube starts from the first playlist item
            if (this.videoId) {
                playerConfig.videoId = this.videoId;
            }

            // Add no-cookie host if option is enabled (helps with Firefox bot detection)
            if (this.options.noCookie) {
                playerConfig.host = 'https://www.youtube-nocookie.com';
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Using youtube-nocookie.com domain for privacy-enhanced mode');
                }
            }

            // Create YouTube player inside the inner mount node so ytPlayerContainer stays attached
            this.ytPlayer = new YT.Player(this.ytPlayerMount.id, playerConfig);

            // Force iframe to fill container properly
            setTimeout(() => {
                const iframe = this.ytPlayerContainer.querySelector('iframe');
                if (iframe) {
                    iframe.style.cssText = 'position:absolute!important;top:0!important;left:0!important;width:100%!important;height:100%!important;';
                    if (this.api.player.options.debug) console.log('[YT Plugin] Iframe forced to absolute positioning');
                }
            }, 500);

            if (this.api.player.options.debug) console.log('[YT Plugin] YouTube player created');
            this.api.triggerEvent('youtubeplugin:videoloaded', {
                videoId: this.videoId,
                playlistId: this.playlistId
            });
        }

        setAdaptiveQuality() {
            if (!this.ytPlayer) return;

            try {
                // Check video duration first
                const duration = this.ytPlayer.getDuration();
                const durationMinutes = duration / 60;

                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Video duration:', Math.floor(durationMinutes), 'minutes');
                }

                // For videos longer than 2 hours, cap at 1080p
                if (durationMinutes > 120) {
                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin] Long video detected - capping at 1080p');
                    }
                    this.ytPlayer.setPlaybackQuality('hd1080');
                    return; // Exit early, don't check connection
                }

                // Normal adaptive quality for shorter videos
                const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
                let suggestedQuality = 'default';

                if (connection) {
                    const effectiveType = connection.effectiveType;
                    const downlink = connection.downlink;

                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin] Connection:', effectiveType, 'Downlink:', downlink, 'Mbps');
                    }

                    if (effectiveType === 'slow-2g' || downlink < 0.5) {
                        suggestedQuality = 'small';
                    } else if (effectiveType === '2g' || downlink < 1) {
                        suggestedQuality = 'medium';
                    } else if (effectiveType === '3g' || downlink < 2.5) {
                        suggestedQuality = 'large';
                    } else if (downlink < 5) {
                        suggestedQuality = 'hd720';
                    } else if (downlink < 10) {
                        suggestedQuality = 'hd1080';
                    } else if (downlink < 20) {
                        suggestedQuality = 'hd1440';
                    } else if (downlink < 35) {
                        suggestedQuality = 'hd2160';
                    } else {
                        suggestedQuality = 'highres';
                    }

                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin] Setting suggested quality:', suggestedQuality);
                    }

                    this.ytPlayer.setPlaybackQuality(suggestedQuality);
                } else {
                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin] Connection API not available, using large (480p) as safe default');
                    }
                    this.ytPlayer.setPlaybackQuality('large');
                }
            } catch (error) {
                if (this.api.player.options.debug) {
                    console.error('[YT Plugin] Error setting adaptive quality:', error);
                }
            }
        }

        createMouseMoveOverlay() {
            if (this.mouseMoveOverlay) return;

            // Do NOT create overlay if YouTube native UI is enabled (ToS compliant)
            if (this.options.showYouTubeUI) {
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Skipping overlay - YouTube native UI enabled (ToS compliant)');
                }

                // Enable clicks on YouTube player
                if (this.options.mouseClick !== false) {
                    this.enableYouTubeClicks();
                }

                // Setup mouse detection for custom controls visibility
                this.setupMouseMoveDetection();
                return;
            }

            this.mouseMoveOverlay = document.createElement('div');
            this.mouseMoveOverlay.className = 'yt-mousemove-overlay';

            // Apply pointer-events based on mouseClick option
            const pointerEvents = this.options.mouseClick ? 'none' : 'auto';

            this.mouseMoveOverlay.style.cssText = `
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        z-index: 2;
        background: transparent;
        pointer-events: ${pointerEvents};
        cursor: auto;
    `;

            this.api.container.insertBefore(this.mouseMoveOverlay, this.api.controls);

            // Setup mouse detection
            this.setupMouseMoveDetection();

            // Only add event listeners if mouseClick is disabled
            if (!this.options.mouseClick) {
                this.mouseMoveOverlay.addEventListener('mousemove', (e) => {
                    if (this.api.player.onMouseMove) {
                        this.api.player.onMouseMove(e);
                    }
                });

                this.mouseMoveOverlay.addEventListener('click', (e) => {
                    const doubleTap = this.api.player.options.doubleTapPause;
                    const pauseClick = this.api.player.options.pauseClick;

                    if (doubleTap) {
                        let controlsHidden = false;
                        if (this.api.controls) {
                            controlsHidden = this.api.controls.classList.contains('hide');
                        }

                        if (!controlsHidden) {
                            const controls = this.player.container.querySelector('.controls');
                            if (controls) {
                                controlsHidden = controls.classList.contains('hide');
                            }
                        }

                        if (!controlsHidden && this.api.controls) {
                            const style = window.getComputedStyle(this.api.controls);
                            controlsHidden = style.opacity === '0' || style.visibility === 'hidden';
                        }

                        if (controlsHidden) {
                            if (this.api.player.showControlsNow) {
                                this.api.player.showControlsNow();
                            }
                            if (this.api.player.resetAutoHideTimer) {
                                this.api.player.resetAutoHideTimer();
                            }
                            return;
                        }

                        this.togglePlayPauseYT();
                    } else if (pauseClick) {
                        this.togglePlayPauseYT();
                    }
                });
            }
        }

        // monitor mouse movement over container
        setupMouseMoveDetection() {
            // track last mouse position
            this.lastMouseX = null;
            this.lastMouseY = null;
            this.mouseCheckInterval = null;

            // Listener on container
            this.api.container.addEventListener('mouseenter', () => {
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Mouse entered player container');
                }

                // show controls immediately
                if (this.api.player.showControlsNow) {
                    this.api.player.showControlsNow();
                }
                if (this.api.player.resetAutoHideTimer) {
                    this.api.player.resetAutoHideTimer();
                }

                // reset YouTube's internal auto-hide timer
                this.resetYouTubeAutoHideTimer();

                // start monitoring
                this.startMousePositionTracking();
            });

            this.api.container.addEventListener('mouseleave', () => {
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Mouse left player container');
                }

                // stop monitoring
                this.stopMousePositionTracking();
            });

            // capture mouse move on container
            this.api.container.addEventListener('mousemove', (e) => {
                this.lastMouseX = e.clientX;
                this.lastMouseY = e.clientY;

                if (this.api.player.onMouseMove) {
                    this.api.player.onMouseMove(e);
                }

                if (this.api.player.resetAutoHideTimer) {
                    this.api.player.resetAutoHideTimer();
                }

                // reset youtube 's internal auto-hide timer on any mouse move
                this.resetYouTubeAutoHideTimer();
            });
        }

        // check mouse position on iframe
        startMousePositionTracking() {
            if (this.mouseCheckInterval) return;

            this.mouseCheckInterval = setInterval(() => {
                // Listener to capture mouse position on iframe
                const handleGlobalMove = (e) => {
                    const newX = e.clientX;
                    const newY = e.clientY;

                    // if mouse is moving
                    if (this.lastMouseX !== newX || this.lastMouseY !== newY) {
                        this.lastMouseX = newX;
                        this.lastMouseY = newY;

                        // verify if mouse is enter the container
                        const rect = this.api.container.getBoundingClientRect();
                        const isInside = (
                            newX >= rect.left &&
                            newX <= rect.right &&
                            newY >= rect.top &&
                            newY <= rect.bottom
                        );

                        if (isInside) {
                            if (this.api.player.showControlsNow) {
                                this.api.player.showControlsNow();
                            }
                            if (this.api.player.resetAutoHideTimer) {
                                this.api.player.resetAutoHideTimer();
                            }
                        }
                    }
                };

                // Listener temp
                document.addEventListener('mousemove', handleGlobalMove, { once: true, passive: true });
            }, 100); // Check every 100ms
        }

        stopMousePositionTracking() {
            if (this.mouseCheckInterval) {
                clearInterval(this.mouseCheckInterval);
                this.mouseCheckInterval = null;
            }
        }

        // enable or disable clicks over youtube player
        enableYouTubeClicks() {
            if (this.ytPlayerContainer) {
                this.ytPlayerContainer.style.pointerEvents = 'auto';

                const iframe = this.ytPlayerContainer.querySelector('iframe');
                if (iframe) {
                    iframe.style.pointerEvents = 'auto';
                }

                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] YouTube clicks enabled - overlay transparent');
                }
            }
        }

        togglePlayPauseYT() {
            if (!this.ytPlayer) return;

            try {
                const state = this.ytPlayer.getPlayerState();

                if (state === YT.PlayerState.PLAYING) {
                    this.ytPlayer.pauseVideo();
                } else if (state === YT.PlayerState.PAUSED ||
                    state === YT.PlayerState.CUED ||
                    state === YT.PlayerState.UNSTARTED ||
                    state === -1) {
                    // Handle all non-playing states including initial/unstarted
                    this.ytPlayer.playVideo();
                }
            } catch (error) {
                if (this.api.player.options.debug) console.error('[YT Plugin] Error toggling play/pause:', error);
            }
        }

        removeMouseMoveOverlay() {
            if (this.mouseMoveOverlay) {
                this.mouseMoveOverlay.remove();
                this.mouseMoveOverlay = null;
            }

            // stop tracking mouse
            this.stopMousePositionTracking();
        }

        hidePosterOverlay() {
            const posterOverlay = this.api.container.querySelector('.video-poster-overlay');
            if (posterOverlay) {
                posterOverlay.classList.add('hidden');
                posterOverlay.classList.remove('visible');
            }
        }

        showPosterOverlay() {
            const posterOverlay = this.api.container.querySelector('.video-poster-overlay');
            if (posterOverlay && this.api.player.options.poster) {
                posterOverlay.classList.remove('hidden');
                posterOverlay.classList.add('visible');
            }
        }

        hideInitialLoading() {
            const initialLoading = this.api.container.querySelector('.initial-loading');
            if (initialLoading) initialLoading.style.display = 'none';
        }

        hideLoadingOverlay() {
            const loadingOverlay = this.api.container.querySelector('.loading-overlay');
            if (loadingOverlay) {
                loadingOverlay.classList.remove('show');
                loadingOverlay.style.display = 'none';
            }
        }

        onPlayerReady(event) {
            if (this.api.player.options.debug) console.log('[YT Plugin] Player ready event fired');
            // Force visibility
            this.api.video.style.removeProperty('display');
            this.ytPlayerContainer.style.display = 'block';
            this.ytPlayerContainer.style.visibility = 'visible';
            this.ytPlayerContainer.style.opacity = '1';
            this.ytPlayerContainer.style.zIndex = '2';
            if (this.api.player.options.debug) console.log('[YT Plugin]  Forced container visibility');
            // Force visibility with !important via CSS injection
            const forceVisibilityCSS = document.createElement('style');
            forceVisibilityCSS.id = 'yt-force-visibility-' + this.player.video.id;
            forceVisibilityCSS.textContent = `
    #yt-player-container-${this.player.video.id} {
        display: block !important;
        visibility: visible !important;
        opacity: 1 !important;
        z-index: 2 !important;
    }
`;
            document.head.appendChild(forceVisibilityCSS);
            if (this.api.player.options.debug) console.log('[YT Plugin] CSS force visibility injected');

            // Populate initial video ID and playlist state when playing a playlist-only URL
            if (this.isPlaylistMode()) {
                this.bindPlaylistButtons();
                try {
                    const data = this.ytPlayer.getVideoData ? this.ytPlayer.getVideoData() : null;
                    if (!this.videoId && data && data.video_id) {
                        this.videoId = data.video_id;
                    }
                } catch (e) {
                    // Ignore until playlist metadata becomes available
                }
                this.updatePlaylistButtonsUI();
                this.loadPlaylistItems();
                setTimeout(() => {
                    this.ensurePlaylistItemsFallback();
                    this.updatePlaylistButtonsUI();
                }, 800);
            }

            // Enable YouTube clicks if option is set
            if (this.options.mouseClick) {
                this.enableYouTubeClicks();
            }
            this.hideLoadingOverlay();
            this.hideInitialLoading();
            this.injectYouTubeCSSOverride();
            // inject controlbar gradient styles
            this.injectControlbarGradientStyles();

            this.syncControls();

            // Start buffer monitoring for auto quality adjustment
            this.startBufferMonitoring();

            // Create YouTube controls button
            this.createYouTubeControlsButton();

            // Hide custom controls when YouTube native UI is enabled
            if (this.options.showYouTubeUI) {
                // Hide controls
                if (this.api.controls) {
                    this.api.controls.style.display = 'none';
                    this.api.controls.style.opacity = '0';
                    this.api.controls.style.visibility = 'hidden';
                    this.api.controls.style.pointerEvents = 'none';
                }

                // Hide YouTube controls with CSS if showYouTubeUI is false
                if (!this.options.showYouTubeUI) {
                    const iframe = this.ytPlayerContainer.querySelector('iframe');
                    if (iframe) {
                        iframe.style.pointerEvents = 'none'; // Block clicks to YouTube controls

                        if (this.api.player.options.debug) {
                            console.log('[YT Plugin] YouTube controls hidden with CSS (showYouTubeUI: false)');
                        }
                    }
                }

                // Hide overlay title (Updated to the actual class: .player-top-bar)
                const topBar = this.api.container.querySelector('.player-top-bar');
                if (topBar) {
                    topBar.style.display = 'none';
                    topBar.style.opacity = '0';
                    topBar.style.visibility = 'hidden';
                    topBar.style.pointerEvents = 'none';
                }

                // Hide watermark (Updated to the actual class: .video-watermark)
                const watermark = this.api.container.querySelector('.video-watermark');
                if (watermark) {
                    watermark.style.display = 'none';
                    watermark.style.opacity = '0';
                    watermark.style.visibility = 'hidden';
                    watermark.style.pointerEvents = 'none';
                }

                // Force hide via CSS
                this.forceHideCustomControls();
            }

            // Handle responsive layout for PiP, playlist, and subtitles buttons
            this.handleResponsiveLayout();

            this.playAttemptTimeout = null;

            // Hide PiP from settings menu (separate function, called after responsive layout)
            setTimeout(() => this.hidePipFromSettingsMenuOnly(), 500);

            // Check if this is a live stream
            setTimeout(() => this.checkIfLiveStream(), 2000);
            setTimeout(() => this.checkIfLiveStream(), 5000);
            // Set adaptive quality based on connection
            setTimeout(() => this.setAdaptiveQuality(), 1000);

            // Listen for window resize
            if (!this.resizeListenerAdded) {
                window.addEventListener('resize', () => this.handleResponsiveLayout());
                this.resizeListenerAdded = true;
            }

            // Load qualities with multiple attempts
            setTimeout(() => this.loadAvailableQualities(), 500);

            // Load captions with multiple attempts
            setTimeout(() => this.loadAvailableCaptions(), 500);

            if (this.options.quality && this.options.quality !== 'default') {
                setTimeout(() => this.setQuality(this.options.quality), 1000);
            }

            // Update player watermark with channel data
            if (this.options.enableChannelWatermark && this.videoId) {
                this.updatePlayerWatermark();
            }

            // Load and display chapters if API key and videoId are available
            if (this.options.apiKey && this.videoId) {
                this.fetchVideoChapters(this.videoId).then(chapters => {
                    if (chapters) {
                        this.displayChaptersOnProgressBar(chapters);
                    }
                });
            }

            // Clear expired cache entries on player ready
            this.clearExpiredCache();

            // Set auto caption language
            if (this.options.autoCaptionLanguage) {
                setTimeout(() => this.setAutoCaptionLanguage(), 1500);
            }

            // Check initial caption state AFTER captions are loaded and menu is built
            setTimeout(() => {
                this.checkInitialCaptionState();
            }, 2500); // after 2.5s

            // Initialize cursor synchronization with player's auto-hide system
            if (!this.options.showYouTubeUI && this.api.player.options.hideCursor) {
                // Hook into player's hideControlsNow method
                const originalHideControlsNow = this.api.player.hideControlsNow;
                this.api.player.hideControlsNow = function () {
                    originalHideControlsNow.call(this);
                    // Cursor is already hidden by the player's hideCursor() call inside hideControlsNow
                };

                // Hook into player's showControlsNow method
                const originalShowControlsNow = this.api.player.showControlsNow;
                this.api.player.showControlsNow = function () {
                    originalShowControlsNow.call(this);
                    // Cursor is already shown by the player's showCursor() call inside showControlsNow
                };

                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Cursor sync hooks installed');
                }
            }

            // Check user preference for native controls
            if (this.getUserNativeControlsPreference()) {
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] User prefers native controls - showing them');
                }

                setTimeout(() => {
                    this.showYouTubeNativeControls();
                }, 1000);
            }

            if (this.api.player.options.debug) console.log('YT Plugin: Setup completed');
            this.api.triggerEvent('youtubeplugin:playerready', {});
        }

        forceHideCustomControls() {
            // Remove old style if it exists to refresh with new classes
            const existingStyle = document.getElementById('yt-force-hide-controls');
            if (existingStyle) {
                existingStyle.remove();
            }

            const style = document.createElement('style');
            style.id = 'yt-force-hide-controls';
            style.textContent = `
        .video-wrapper.youtube-native-ui .controls,
        .video-wrapper.youtube-native-ui .player-top-bar,
        .video-wrapper.youtube-native-ui .video-watermark {
            display: none !important;
            opacity: 0 !important;
            visibility: hidden !important;
            pointer-events: none !important;
        }
    `;
            document.head.appendChild(style);

            this.api.container.classList.add('youtube-native-ui');

            if (this.api.player.options.debug) {
                console.log('[YT Plugin] CSS injected - custom elements hidden (updated classes)');
            }
        }

        checkIfLiveStream() {
            if (this.api.player.options.debug) {
                console.log('[YT Plugin] Starting live stream check...');
            }

            if (!this.ytPlayer) {
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] ytPlayer not available');
                }
                return false;
            }

            try {
                // Method 1: Check video data for isLive property
                if (this.ytPlayer.getVideoData) {
                    const videoData = this.ytPlayer.getVideoData();

                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin] Video Data:', videoData);
                    }

                    // Check if video data indicates it's live
                    if (videoData.isLive || videoData.isLiveBroadcast) {
                        if (this.api.player.options.debug) {
                            console.log('[YT Plugin] LIVE detected via videoData.isLive');
                        }
                        this.isLiveStream = true;
                        this.handleLiveStreamUI();
                        return true;
                    }
                }

                // Method 2: Check duration - live streams have special duration values
                if (this.ytPlayer.getDuration) {
                    const duration = this.ytPlayer.getDuration();

                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin] Initial duration:', duration);
                    }

                    setTimeout(() => {
                        if (!this.ytPlayer || !this.ytPlayer.getDuration) {
                            if (this.api.player.options.debug) {
                                console.log('[YT Plugin] ytPlayer lost during duration check');
                            }
                            return;
                        }

                        const newDuration = this.ytPlayer.getDuration();
                        const difference = Math.abs(newDuration - duration);

                        if (this.api.player.options.debug) {
                            console.log('[YT Plugin] Duration after 5s:', newDuration);
                            console.log('[YT Plugin] Duration difference:', difference);
                        }

                        if (difference > 10) {
                            if (this.api.player.options.debug) {
                                console.log('[YT Plugin] LIVE STREAM DETECTED - duration changing significantly');
                            }
                            this.isLiveStream = true;
                            this.handleLiveStreamUI();
                        } else {
                            if (this.api.player.options.debug) {
                                console.log('[YT Plugin] Regular video - duration stable');
                            }
                            this.isLiveStream = false;
                        }
                    }, 5000);
                }

                // Method 3: Check player state
                if (this.ytPlayer.getPlayerState) {
                    const state = this.ytPlayer.getPlayerState();
                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin] Player state:', state);
                    }
                }

            } catch (error) {
                if (this.api.player.options.debug) {
                    console.error('[YT Plugin] Error checking live stream:', error);
                }
            }

            return this.isLiveStream;
        }

        handleLiveStreamUI() {
            if (this.api.player.options.debug) {
                console.log('[YT Plugin] Applying live stream UI changes');
                console.log('[YT Plugin] Container:', this.api.container);
            }

            // Stop time update for live streams
            if (this.timeUpdateInterval) {
                clearInterval(this.timeUpdateInterval);
                this.timeUpdateInterval = null;
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin]  Time update interval stopped');
                }
            }

            // Apply UI changes
            this.hideTimeDisplay();
            this.createLiveBadge();

            // Check if DVR is available before disabling progress bar
            this.checkDVRAvailability();

            this.startLiveMonitoring();

            // Force progress bar to 100% for live streams
            this.liveProgressInterval = setInterval(() => {
                if (this.isLiveStream && this.api.player.progressFilled) {
                    this.api.player.progressFilled.style.width = '100%';

                    if (this.api.player.progressHandle) {
                        this.api.player.progressHandle.style.left = '100%';
                    }
                }
            }, 100); // Every 100ms to override any other updates

            if (this.api.player.options.debug) {
                console.log('[YT Plugin]  Live UI setup complete');
            }
        }

        checkDVRAvailability() {
            const progressContainer = this.api.container.querySelector('.progress-container');
            const progressFill = this.api.container.querySelector('.progress-fill');

            if (progressContainer) {
                progressContainer.style.opacity = '0.3';
                progressContainer.style.pointerEvents = 'none';
            }

            // Set darkgoldenrod during test
            if (progressFill) {
                progressFill.style.backgroundColor = 'darkgoldenrod';
            }

            setTimeout(() => {
                if (!this.ytPlayer) return;

                try {
                    const currentTime = this.ytPlayer.getCurrentTime();
                    const duration = this.ytPlayer.getDuration();
                    const testSeekPosition = Math.max(0, currentTime - 5);

                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin] Testing DVR availability...');
                    }

                    this.ytPlayer.seekTo(testSeekPosition, true);

                    setTimeout(() => {
                        if (!this.ytPlayer) return;

                        const newCurrentTime = this.ytPlayer.getCurrentTime();
                        const seekDifference = Math.abs(newCurrentTime - testSeekPosition);

                        const progressContainer = this.api.container.querySelector('.progress-container');
                        const progressFill = this.api.container.querySelector('.progress-fill');

                        if (seekDifference < 2) {
                            // DVR enabled - restore with theme color
                            if (progressContainer) {
                                progressContainer.style.opacity = '';
                                progressContainer.style.pointerEvents = '';
                            }

                            // Remove inline style to use theme color
                            if (progressFill) {
                                progressFill.style.backgroundColor = ''; // Let theme CSS handle color
                            }

                            if (this.api.player.options.debug) {
                                console.log('[YT Plugin]  DVR ENABLED - progress bar active with theme color');
                            }

                            this.ytPlayer.seekTo(duration, true);
                        } else {
                            // No DVR - keep darkgoldenrod
                            this.modifyProgressBarForLive();

                            if (this.api.player.options.debug) {
                                console.log('[YT Plugin] DVR DISABLED - progress bar locked with darkgoldenrod');
                            }
                        }
                    }, 500);

                } catch (error) {
                    if (this.api.player.options.debug) {
                        console.error('[YT Plugin] Error checking DVR:', error);
                    }
                    this.modifyProgressBarForLive();
                }
            }, 1000);
        }

        createLiveBadge() {
            // Remove existing badge if present
            let existingBadge = this.api.container.querySelector('.live-badge');
            if (existingBadge) {
                existingBadge.remove();
            }

            // Create LIVE badge
            const liveBadge = document.createElement('div');
            liveBadge.className = 'live-badge';
            liveBadge.innerHTML = 'LIVE';
            liveBadge.style.cssText = `
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: #ff0000;
        color: white;
        padding: 2px 8px;
        border-radius: 3px;
        font-size: 12px;
        font-weight: bold;
        cursor: pointer;
        user-select: none;
        margin-left: 8px;
    `;

            // Add pulsing indicator style
            if (!document.getElementById('live-badge-style')) {
                const style = document.createElement('style');
                style.id = 'live-badge-style';
                style.textContent = `
            .live-indicator {
                width: 8px;
                height: 8px;
                background: white;
                border-radius: 50%;
                animation: live-pulse 1.5s ease-in-out infinite;
            }
            @keyframes live-pulse {
                0%, 100% { opacity: 1; }
                50% { opacity: 0.3; }
            }
        `;
                document.head.appendChild(style);
            }

            // Click to return to live
            liveBadge.addEventListener('click', (e) => {
                e.stopPropagation();
                this.seekToLive();
            });

            // Insert badge in control bar, next to time display area
            const controlsLeft = this.api.container.querySelector('.controls-left');
            if (controlsLeft) {
                controlsLeft.appendChild(liveBadge);
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Live badge added to controls-left');
                }
            } else {
                // Fallback: add to container
                this.api.container.appendChild(liveBadge);
                liveBadge.style.position = 'absolute';
                liveBadge.style.left = '10px';
                liveBadge.style.bottom = '50px';
                liveBadge.style.zIndex = '11';
            }
        }

        seekToLive() {
            if (!this.ytPlayer || !this.isLiveStream) return;

            try {
                // For live streams, seek to the current live position
                const duration = this.ytPlayer.getDuration();
                this.ytPlayer.seekTo(duration, true);

                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Seeking to live edge:', duration);
                }

                // Immediately update badge to red (will be confirmed by monitoring)
                const badge = this.api.container.querySelector('.live-badge');
                if (badge) {
                    badge.style.background = '#ff0000';
                    badge.textContent = 'LIVE';
                    badge.title = '';
                }

                this.isAtLiveEdge = true;

            } catch (error) {
                if (this.api.player.options.debug) {
                    console.error('[YT Plugin] Error seeking to live:', error);
                }
            }
        }

        hideTimeDisplay() {
            // Hide both current time and duration elements
            const currentTimeEl = this.api.container.querySelector('.current-time');
            const durationEl = this.api.container.querySelector('.duration');

            if (currentTimeEl) {
                currentTimeEl.style.display = 'none';
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Current time hidden');
                }
            }

            if (durationEl) {
                durationEl.style.display = 'none';
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Duration hidden');
                }
            }
        }

        showTimeDisplay() {
            const currentTimeEl = this.api.container.querySelector('.current-time');
            const durationEl = this.api.container.querySelector('.duration');

            if (currentTimeEl) {
                currentTimeEl.style.display = '';
            }

            if (durationEl) {
                durationEl.style.display = '';
            }
        }

        modifyProgressBarForLive() {
            const progressContainer = this.api.container.querySelector('.progress-container');
            const progressHandle = this.api.container.querySelector('.progress-handle');
            const progressFill = this.api.container.querySelector('.progress-fill');

            if (progressContainer) {
                // Disable all pointer events on progress bar
                progressContainer.style.pointerEvents = 'none';
                progressContainer.style.cursor = 'default';
                progressContainer.style.opacity = '0.6';

                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Progress bar disabled for live stream');
                }
            }

            if (progressHandle) {
                progressHandle.style.display = 'none';
            }

            // Change color to darkgoldenrod when disabled
            if (progressFill) {
                progressFill.style.backgroundColor = 'darkgoldenrod';

                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Progress fill color changed to darkgoldenrod');
                }
            }
        }

        restoreProgressBarNormal() {
            const progressContainer = this.api.container.querySelector('.progress-container');
            const progressHandle = this.api.container.querySelector('.progress-handle');
            const progressFill = this.api.container.querySelector('.progress-fill');

            if (progressContainer) {
                progressContainer.style.pointerEvents = '';
                progressContainer.style.cursor = '';
                progressContainer.style.opacity = '';
            }

            if (progressHandle) {
                progressHandle.style.display = '';
            }

            // Remove inline backgroundColor to let CSS theme take over
            if (progressFill) {
                progressFill.style.backgroundColor = ''; // Reset to theme color

                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Progress fill color restored to theme default');
                }
            }
        }

        startLiveMonitoring() {
            if (this.liveCheckInterval) {
                clearInterval(this.liveCheckInterval);
            }

            this.liveCheckInterval = setInterval(() => {
                if (!this.ytPlayer || !this.isLiveStream) return;

                try {
                    const currentTime = this.ytPlayer.getCurrentTime();
                    const duration = this.ytPlayer.getDuration();
                    const latency = duration - currentTime;
                    const playerState = this.ytPlayer.getPlayerState();

                    const badge = this.api.container.querySelector('.live-badge');
                    if (badge) {
                        // Check player state first
                        if (playerState === YT.PlayerState.PAUSED) {
                            // Keep orange when paused - don't override
                            badge.style.background = '#ff8800';
                            badge.textContent = '⏸ LIVE';
                            badge.title = 'Livestreaming in Pause';

                            if (this.api.player.options.debug) {
                                console.log('[YT Plugin] Live paused (monitoring)');
                            }
                        } else if (playerState === YT.PlayerState.PLAYING) {
                            // Only update color if playing
                            // Check latency only if duration is reasonable
                            if (latency > 60) {
                                // DE-SYNCED - Black background
                                badge.style.background = '#1a1a1a';
                                badge.textContent = 'LIVE';
                                badge.title = `${Math.floor(latency)} seconds back from the live`;
                                this.isAtLiveEdge = false;

                                if (this.api.player.options.debug) {
                                    console.log('[YT Plugin] De-synced, latency:', latency.toFixed(1), 's');
                                }
                            } else {
                                // AT LIVE EDGE - Red background
                                badge.style.background = '#ff0000';
                                badge.textContent = 'LIVE';
                                badge.title = 'Livestreaming';
                                this.isAtLiveEdge = true;

                                if (this.api.player.options.debug) {
                                    console.log('[YT Plugin] At live edge');
                                }
                            }
                        }
                    }

                } catch (error) {
                    if (this.api.player.options.debug) {
                        console.error('[YT Plugin] Error monitoring live:', error);
                    }
                }
            }, 2000); // Check every 2 seconds
        }

        handleLiveStreamEnded() {
            if (this.api.player.options.debug) {
                console.log('[YT Plugin] Handling live stream end transition');
            }

            // Stop live monitoring
            if (this.liveCheckInterval) {
                clearInterval(this.liveCheckInterval);
                this.liveCheckInterval = null;
            }

            // Update badge to show "REPLAY" or remove it
            const badge = this.api.container.querySelector('.live-badge');
            if (badge) {
                // Option 1: Change to REPLAY badge
                badge.textContent = 'REPLAY';
                badge.style.background = '#555555';
                badge.style.cursor = 'default';
                badge.title = 'Live stream recording';

                // Remove click handler since there's no live to seek to
                const newBadge = badge.cloneNode(true);
                badge.parentNode.replaceChild(newBadge, badge);

                // Option 2: Remove badge entirely after 5 seconds
                setTimeout(() => {
                    if (newBadge && newBadge.parentNode) {
                        newBadge.remove();
                    }
                }, 5000);

                if (this.api.player.options.debug) {
                    console.log('[YT Plugin]  Badge updated to REPLAY mode');
                }
            }

            // Restore normal player behavior
            this.isLiveStream = false;
            this.isAtLiveEdge = false;

            // Re-enable progress bar
            this.restoreProgressBarNormal();

            // Show time display again
            this.showTimeDisplay();

            if (this.liveProgressInterval) {
                clearInterval(this.liveProgressInterval);
                this.liveProgressInterval = null;
            }

            if (this.api.player.options.debug) {
                console.log('[YT Plugin]  Transitioned from LIVE to REPLAY mode');
            }
        }

        onApiChange(event) {
            if (this.api.player.options.debug) console.log('[YT Plugin] API changed event - loading captions');
            setTimeout(() => this.loadAvailableCaptions(), 500);
        }

        injectYouTubeCSSOverride() {
            if (document.getElementById('youtube-controls-override')) {
                return;
            }

            const style = document.createElement('style');
            style.id = 'youtube-controls-override';
            style.textContent = `
        .video-wrapper.youtube-active .quality-control,
        .video-wrapper.youtube-active .subtitles-control {
            display: block !important;
            visibility: visible !important;
            opacity: 1 !important;
        }

        /* Make watermark circular */
        .video-wrapper .watermark,
        .video-wrapper .watermark-image,
        .video-wrapper .watermark img {
            border-radius: 50% !important;
            overflow: hidden !important;
        }

        /* Hide cursor */
        .video-wrapper.hide-cursor,
        .video-wrapper.hide-cursor * {
            cursor: none !important;
        }

        /* Ensure cursor is visible on controls */
        .video-wrapper.hide-cursor .controls,
        .video-wrapper.hide-cursor .controls * {
            cursor: default !important;
        }

        /* Ensure cursor is visible on buttons */
        .video-wrapper.hide-cursor .control-btn,
        .video-wrapper.hide-cursor .control-btn * {
            cursor: pointer !important;
        }

        /* Ensure iframe doesn't override */
        .video-wrapper.hide-cursor iframe {
            cursor: auto !important;
        }
    `;

            document.head.appendChild(style);
            this.api.container.classList.add('youtube-active');

            // Add chapter styles
            const chapterStyles = `
        /* Chapter segments styling */
        .chapter-segment {
            box-sizing: border-box;
        }
        
        /* Make progress fill respect chapter segments */
        .progress-filled {
            z-index: 5 !important;
            pointer-events: none;
        }
        
        /* Ensure chapter markers are visible */
        .chapter-marker {
            z-index: 6 !important;
        }
        
        /* Enhanced tooltip */
        .yt-seek-tooltip {
            animation: fadeIn 0.15s ease-in-out;
        }
        
        @keyframes fadeIn {
            from {
                opacity: 0;
                transform: translateX(-50%) translateY(-5px);
            }
            to {
                opacity: 1;
                transform: translateX(-50%) translateY(0);
            }
        }
        
        /* Hover effect on progress container */
        .progress-container:hover .chapter-segment {
            background: rgba(255, 255, 255, 0.4) !important;
        }
    `;

            style.textContent = chapterStyles;
            document.head.appendChild(style);

            if (this.api.player.options.debug) {
                console.log('YT Plugin: CSS override injected');
            }
        }

        /**
         * Inject CSS styles for controlbar and title overlay gradients
         * Uses YouTube-specific selectors to avoid conflicts with other plugins
         */
        injectControlbarGradientStyles() {
            // Check if styles are already injected
            if (document.getElementById('yt-controlbar-gradient-styles')) {
                return;
            }

            // Validate opacity values (must be between 0 and 1)
            const controlBarOpacity = Math.max(0, Math.min(1, this.options.controlBarOpacity));
            const titleOverlayOpacity = Math.max(0, Math.min(1, this.options.titleOverlayOpacity));

            // Create style element
            const style = document.createElement('style');
            style.id = 'yt-controlbar-gradient-styles';

            // CSS with YouTube-specific selectors to avoid conflicts
            style.textContent = `
        /* Controlbar gradient - dark opaque at bottom, semi-transparent at top */
        /* ONLY applied when YouTube plugin is active */
        .video-wrapper.youtube-active .controls {
            background: linear-gradient(
                to top,
                rgba(0, 0, 0, ${controlBarOpacity}) 0%,           /* Maximum opacity at bottom */
                rgba(0, 0, 0, ${controlBarOpacity * 0.89}) 20%,   /* 89% of max opacity */
                rgba(0, 0, 0, ${controlBarOpacity * 0.74}) 40%,   /* 74% */
                rgba(0, 0, 0, ${controlBarOpacity * 0.53}) 60%,   /* 53% */
                rgba(0, 0, 0, ${controlBarOpacity * 0.32}) 80%,   /* 32% */
                rgba(0, 0, 0, ${controlBarOpacity * 0.21}) 100%   /* 21% at top */
            ) !important;
            backdrop-filter: blur(3px);
            min-height: 60px;
            padding-bottom: 10px;
        }
        
        /* Title overlay gradient - dark opaque at top, semi-transparent at bottom */
        /* ONLY applied when YouTube plugin is active */
        .video-wrapper.youtube-active .title-overlay {
            background: linear-gradient(
                to bottom,
                rgba(0, 0, 0, ${titleOverlayOpacity}) 0%,           /* Maximum opacity at top */
                rgba(0, 0, 0, ${titleOverlayOpacity * 0.89}) 20%,   /* 89% of max opacity */
                rgba(0, 0, 0, ${titleOverlayOpacity * 0.74}) 40%,   /* 74% */
                rgba(0, 0, 0, ${titleOverlayOpacity * 0.53}) 60%,   /* 53% */
                rgba(0, 0, 0, ${titleOverlayOpacity * 0.32}) 80%,   /* 32% */
                rgba(0, 0, 0, ${titleOverlayOpacity * 0.21}) 100%   /* 21% at bottom */
            ) !important;
            backdrop-filter: blur(3px);
            min-height: 80px;
            padding-top: 20px;
        }
        
        /* Keep controlbar visible when video is paused */
        .video-wrapper.youtube-active.video-paused .controls.show {
            opacity: 1 !important;
            visibility: visible !important;
        }
        
        /* Keep title overlay visible when video is paused */
        .video-wrapper.youtube-active.video-paused .title-overlay.show {
            opacity: 1 !important;
            visibility: visible !important;
        }
    `;

            // Append style to document head
            document.head.appendChild(style);

            // Debug logging
            if (this.api.player.options.debug) {
                console.log('[YT Plugin] Controlbar and title overlay gradient styles injected');
                console.log(`[YT Plugin] ControlBar opacity: ${controlBarOpacity}, TitleOverlay opacity: ${titleOverlayOpacity}`);
            }
        }

        // ===== QUALITY CONTROL METHODS =====

        loadAvailableQualities() {
            if (!this.ytPlayer || !this.ytPlayer.getAvailableQualityLevels) {
                if (this.api.player.options.debug) console.log('[YT Plugin] Player not ready for quality check');
                return;
            }

            const rawQualities = this.ytPlayer.getAvailableQualityLevels();
            if (this.api.player.options.debug) console.log('[YT Plugin] Raw qualities from YouTube:', rawQualities);

            if (rawQualities && rawQualities.length > 0) {
                const uniqueQualities = rawQualities.filter((q, index, self) => {
                    return q !== 'auto' && self.indexOf(q) === index;
                });

                this.availableQualities = uniqueQualities.map(quality => ({
                    id: quality,
                    label: this.getQualityLabel(quality),
                    value: quality
                }));

                if (this.api.player.options.debug) console.log('[YT Plugin]  Qualities loaded:', this.availableQualities);
                this.api.triggerEvent('youtubeplugin:qualitiesloaded', { qualities: this.availableQualities });
                this.injectFakeQualities();
                this.createQualityControl();
                this.startQualityMonitoring();
            } else if (this.qualityCheckAttempts < 10) {
                this.qualityCheckAttempts++;
                if (this.api.player.options.debug) console.log(`[YT Plugin] Retry quality load (${this.qualityCheckAttempts}/10)`);
                setTimeout(() => this.loadAvailableQualities(), 1000);
            }
        }

        startQualityMonitoring() {
            if (this.qualityMonitorInterval) {
                clearInterval(this.qualityMonitorInterval);
            }

            this.qualityMonitorInterval = setInterval(() => {
                if (!this.ytPlayer || !this.ytPlayer.getPlaybackQuality) return;

                const actualQuality = this.ytPlayer.getPlaybackQuality();

                // Only update UI if in AUTO mode, otherwise respect manual selection
                if (this.userQualityChoice === 'default' || this.userQualityChoice === 'auto') {
                    if (actualQuality !== this.currentPlayingQuality) {
                        this.currentPlayingQuality = actualQuality;
                        if (this.api.player.options.debug) {
                            console.log('[YT Plugin] Playing quality changed to:', actualQuality);
                        }
                        this.updateQualityMenuPlayingState(actualQuality);
                    }

                    const qualityLabel = this.getQualityLabel(actualQuality);
                    this.updateQualityButtonDisplay('Auto', qualityLabel);
                }
                // If manual quality selected, keep showing what user chose
                else {
                    // Still monitor actual quality but don't change UI
                    if (actualQuality !== this.currentPlayingQuality) {
                        this.currentPlayingQuality = actualQuality;
                        if (this.api.player.options.debug) {
                            console.log('[YT Plugin] Actual playing quality:', actualQuality, '(requested:', this.currentQuality + ')');
                        }
                    }
                }
            }, 2000);
        }

        createQualityControl() {
            let qualityControl = this.api.container.querySelector('.quality-control');
            if (qualityControl) {
                if (this.api.player.options.debug) console.log('[YT Plugin] Quality control already exists');
                this.updatePlayerQualityMenu();
                return;
            }

            const controlsRight = this.api.container.querySelector('.controls-right');
            if (!controlsRight) {
                if (this.api.player.options.debug) console.error('[YT Plugin] controls-right not found!');
                return;
            }

            const qualityText = this.api.player.t('video_quality');
            const qualityHTML = `
                <div class="quality-control">
                    <button class="control-btn quality-btn" title="${qualityText}">
                        <div class="quality-btn-text">
                            <div class="selected-quality">Auto</div>
                            <div class="current-quality"></div>
                        </div>
                    </button>
                    <div class="quality-menu"></div>
                </div>
            `;

            const fullscreenBtn = controlsRight.querySelector('.fullscreen-btn');
            if (fullscreenBtn) {
                fullscreenBtn.insertAdjacentHTML('beforebegin', qualityHTML);
            } else {
                controlsRight.insertAdjacentHTML('beforeend', qualityHTML);
            }

            if (this.api.player.options.debug) console.log('[YT Plugin] Quality control created in DOM');
            this.updatePlayerQualityMenu();
        }

        injectFakeQualities() {
            if (!this.player.qualities) this.player.qualities = [];
            if (this.player.qualities.length === 0) {
                this.availableQualities.forEach(quality => {
                    this.player.qualities.push({
                        quality: quality.label,
                        src: `youtube:${this.videoId}:${quality.value}`,
                        label: quality.label,
                        type: 'video/youtube'
                    });
                });
                if (this.api.player.options.debug) console.log('[YT Plugin] Fake qualities injected:', this.player.qualities.length);
            }
        }

        updatePlayerQualityMenu() {
            const qualityMenu = this.api.container.querySelector('.quality-menu');
            if (!qualityMenu) {
                if (this.api.player.options.debug) console.error('[YT Plugin] Quality menu not found');
                return;
            }

            if (this.api.player.options.debug) console.log('[YT Plugin] Updating quality menu...');
            qualityMenu.innerHTML = '';

            // Add "Auto" option
            const autoItem = document.createElement('div');
            autoItem.className = 'quality-option selected';
            autoItem.textContent = 'Auto';
            autoItem.dataset.quality = 'auto';
            autoItem.addEventListener('click', () => {
                this.setQuality('default');
                this.updateQualityMenuActiveState('auto');
                this.updateQualityButtonDisplay('Auto', '');
            });
            qualityMenu.appendChild(autoItem);

            // Add quality options (all disabled)
            this.availableQualities.forEach(quality => {
                const menuItem = document.createElement('div');
                menuItem.className = 'quality-option disabled';
                menuItem.textContent = quality.label;
                menuItem.dataset.quality = quality.value;
                menuItem.style.opacity = '0.5';
                menuItem.style.cursor = 'not-allowed';
                menuItem.style.pointerEvents = 'none';
                qualityMenu.appendChild(menuItem);
            });

            // Add separator
            const separator = document.createElement('div');
            separator.style.cssText = 'height: 1px; background: rgba(255,255,255,0.1); margin: 8px 0;';
            qualityMenu.appendChild(separator);

            // Add YouTube native controls button with icon
            const ytBtn = document.createElement('div');
            ytBtn.className = 'quality-option youtube-controls-option';
            ytBtn.style.cssText = 'color: #ff0000; font-weight: 500; cursor: pointer; display: flex; align-items: center; gap: 8px;';

            // Add YouTube icon
            ytBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18" style="flex-shrink: 0;">
            <path d="M21.582,6.186c-0.23-0.86-0.908-1.538-1.768-1.768C18.254,4,12,4,12,4S5.746,4,4.186,4.418 c-0.86,0.23-1.538,0.908-1.768,1.768C2,7.746,2,12,2,12s0,4.254,0.418,5.814c0.23,0.86,0.908,1.538,1.768,1.768 C5.746,20,12,20,12,20s6.254,0,7.814-0.418c0.861-0.23,1.538-0.908,1.768-1.768C22,16.254,22,12,22,12S22,7.746,21.582,6.186z M10,15.464V8.536L16,12L10,15.464z"/>
        </svg>
        <span>Show Native Controls</span>
    `;

            ytBtn.addEventListener('click', () => {
                this.showYouTubeControls();
                qualityMenu.classList.remove('show');
            });
            qualityMenu.appendChild(ytBtn);

            if (this.api.player.options.debug) console.log('[YT Plugin] Quality menu updated');
        }

        showYouTubeControls() {
            if (this.api.player.options.debug) {
                console.log('[YT Plugin] Showing YouTube controls');
            }

            let iframe = this.api.container.querySelector('iframe');
            if (!iframe) iframe = document.querySelector('iframe');

            const controlbar = this.api.container.querySelector('.controls');
            const titleOverlay = this.api.container.querySelector('.title-overlay');

            if (iframe) {
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin]  Showing YouTube controls');
                }

                // Bring iframe to front
                iframe.style.pointerEvents = 'auto';
                iframe.style.zIndex = '9999';

                // Hide controlbar and title
                if (controlbar) {
                    controlbar.style.display = 'none';
                }
                if (titleOverlay) {
                    titleOverlay.style.display = 'none';
                }

                // Auto-restore after 10 seconds
                this.youtubeControlsTimeout = setTimeout(() => {
                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin] Restoring custom controls after 10 seconds');
                    }
                    this.hideYouTubeControls();
                }, 10000);
            }
        }

        hideYouTubeControls() {
            if (this.api.player.options.debug) {
                console.log('[YT Plugin] Hiding YouTube controls');
            }

            // Clear timeout if exists
            if (this.youtubeControlsTimeout) {
                clearTimeout(this.youtubeControlsTimeout);
                this.youtubeControlsTimeout = null;
            }

            const iframe = this.api.container.querySelector('iframe');
            const controlbar = this.api.container.querySelector('.controls');
            const titleOverlay = this.api.container.querySelector('.title-overlay');

            if (iframe) {
                // Disable clicks on YouTube controls
                if (!this.options.showYouTubeUI) {
                    iframe.style.pointerEvents = 'none';
                }
                // Keep iframe at low z-index to prevent poster
                iframe.style.zIndex = '1';
            }

            // Restore controlbar and title
            if (controlbar) {
                controlbar.style.display = '';
                controlbar.style.zIndex = '10'; // Above iframe
            }
            if (titleOverlay) {
                titleOverlay.style.display = '';
            }

            this.updatePlaylistButtonsUI();

            if (this.api.player.options.debug) {
                console.log('[YT Plugin]  Custom controls restored');
            }
        }

        createYouTubeControlsButton() {
            // Check if button is enabled
            if (!this.options.showNativeControlsButton) {
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Native controls button disabled by option');
                }
                return;
            }

            // Check if button already exists
            if (this.api.container.querySelector('.youtube-controls-btn')) {
                return;
            }

            const controlsRight = this.api.container.querySelector('.controls-right');
            if (!controlsRight) return;

            const buttonHTML = `
    <button class="control-btn youtube-controls-btn" title="Show YouTube Controls">
        <svg viewBox="0 0 24 24" fill="currentColor" width="24" height="24">
            <path d="M21.582,6.186c-0.23-0.86-0.908-1.538-1.768-1.768C18.254,4,12,4,12,4S5.746,4,4.186,4.418 c-0.86,0.23-1.538,0.908-1.768,1.768C2,7.746,2,12,2,12s0,4.254,0.418,5.814c0.23,0.86,0.908,1.538,1.768,1.768 C5.746,20,12,20,12,20s6.254,0,7.814-0.418c0.861-0.23,1.538-0.908,1.768-1.768C22,16.254,22,12,22,12S22,7.746,21.582,6.186z M10,15.464V8.536L16,12L10,15.464z"/>
        </svg>
    </button>
`;

            // Insert before quality control
            const qualityControl = controlsRight.querySelector('.quality-control');
            if (qualityControl) {
                qualityControl.insertAdjacentHTML('beforebegin', buttonHTML);
            } else {
                const fullscreenBtn = controlsRight.querySelector('.fullscreen-btn');
                if (fullscreenBtn) {
                    fullscreenBtn.insertAdjacentHTML('beforebegin', buttonHTML);
                } else {
                    controlsRight.insertAdjacentHTML('beforeend', buttonHTML);
                }
            }

            // Add click listener
            const btn = this.api.container.querySelector('.youtube-controls-btn');
            if (btn) {
                btn.addEventListener('click', () => {
                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin] YouTube controls button clicked');
                    }
                    this.showYouTubeNativeControls();
                });

                // Add custom styling to make it red like YouTube
                btn.style.color = '#ff0000';

                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] YouTube controls button created');
                }
            }
        }

        /**
         * Show YouTube native controls and hide custom controls
         */
        showYouTubeNativeControls() {
            if (this.api.player.options.debug) {
                console.log('[YT Plugin] Showing YouTube native controls');
            }

            // Save user preference
            this.saveUserNativeControlsPreference(true);

            // Hide custom controls
            if (this.api.controls) {
                this.api.controls.style.opacity = '0';
                this.api.controls.style.visibility = 'hidden';
                this.api.controls.style.pointerEvents = 'none';
            }

            // Hide player-top-bar
            const topBar = this.api.container.querySelector('.player-top-bar');
            if (topBar) {
                topBar.style.opacity = '0';
                topBar.style.visibility = 'hidden';
                topBar.style.pointerEvents = 'none';
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] player-top-bar hidden');
                }
            }

            // Hide overlay
            if (this.mouseMoveOverlay) {
                this.mouseMoveOverlay.style.pointerEvents = 'none';
            }

            // Enable YouTube iframe clicks
            const iframe = this.ytPlayerContainer?.querySelector('iframe');
            if (iframe) {
                iframe.style.pointerEvents = 'auto';
            }

            // Set flag to block control bar from showing
            this.nativeControlsActive = true;

            // Hide custom playlist buttons while native YouTube controls are visible
            this.updatePlaylistButtonsUI();

            // Create Return to Custom Controls button
            this.createReturnButton();

            if (this.api.player.options.debug) {
                console.log('[YT Plugin] YouTube native controls shown');
            }
        }

        /**
         * Hide YouTube native controls and show custom controls
         */
        hideYouTubeNativeControls() {
            if (this.api.player.options.debug) {
                console.log('[YT Plugin] Hiding YouTube native controls, showing custom controls');
            }

            // Save user preference
            this.saveUserNativeControlsPreference(false);

            // Show custom controls
            if (this.api.controls) {
                this.api.controls.style.opacity = '';
                this.api.controls.style.visibility = '';
                this.api.controls.style.pointerEvents = '';
            }

            // Show player-top-bar
            const topBar = this.api.container.querySelector('.player-top-bar');
            if (topBar) {
                topBar.style.opacity = '';
                topBar.style.visibility = '';
                topBar.style.pointerEvents = '';
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] player-top-bar shown');
                }
            }

            // Restore overlay
            if (this.mouseMoveOverlay) {
                this.mouseMoveOverlay.style.pointerEvents = 'auto';
            }

            // Disable YouTube iframe clicks (only if mouseClick is false)
            if (!this.options.mouseClick) {
                const iframe = this.ytPlayerContainer?.querySelector('iframe');
                if (iframe) {
                    iframe.style.pointerEvents = 'none';
                }
            }

            // Clear flag to re-enable control bar behavior
            this.nativeControlsActive = false;

            // Restore custom playlist buttons when returning to custom UI in playlist mode
            this.updatePlaylistButtonsUI();

            // Remove return button
            if (this.returnButton) {
                this.returnButton.remove();
                this.returnButton = null;
            }

            if (this.api.player.options.debug) {
                console.log('[YT Plugin] Custom controls restored');
            }
        }

        /**
         * Create button to return to custom controls
         */
        createReturnButton() {
            // Remove existing button if any
            if (this.returnButton) {
                this.returnButton.remove();
            }

            this.returnButton = document.createElement('button');
            this.returnButton.className = 'youtube-return-btn';
            this.returnButton.innerHTML = `
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
            <path d="M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z"/>
        </svg>
    `;
            this.returnButton.title = 'Return to Custom Controls';

            // Style the button - lift above bottom playlist bar when active
            const returnBottom = this.shouldUsePlaylistBottomBar()
                ? (this.options.playlistBarHeight || 36) + 6
                : 8;
            this.returnButton.style.cssText = `
        position: absolute;
        bottom: ${returnBottom}px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 999;
        background: rgba(0, 0, 0, 0.6);
        border: 1px solid rgba(255, 255, 255, 0.3);
        border-radius: 4px;
        width: 50px;
        height: 28px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        opacity: 0.7;
        transition: opacity 0.3s, background 0.3s;
        padding: 0;
        color: white;
    `;

            // Hover effect
            this.returnButton.addEventListener('mouseenter', () => {
                this.returnButton.style.opacity = '1';
                this.returnButton.style.background = 'rgba(0, 0, 0, 0.8)';
            });

            this.returnButton.addEventListener('mouseleave', () => {
                this.returnButton.style.opacity = '0.7';
                this.returnButton.style.background = 'rgba(0, 0, 0, 0.6)';
            });

            // Click handler
            this.returnButton.addEventListener('click', (e) => {
                e.stopPropagation();
                this.hideYouTubeNativeControls();
            });

            // Add to container
            this.api.container.appendChild(this.returnButton);

            if (this.api.player.options.debug) {
                console.log('[YT Plugin] Return button created');
            }
        }

        updateQualityMenuActiveState(qualityValue) {
            const qualityMenu = this.api.container.querySelector('.quality-menu');
            if (!qualityMenu) return;

            qualityMenu.querySelectorAll('.quality-option').forEach(item => {
                if (item.dataset.quality === qualityValue) {
                    item.classList.add('selected');
                } else {
                    item.classList.remove('selected');
                }
            });
        }

        updateQualityMenuPlayingState(actualQuality) {
            const qualityMenu = this.api.container.querySelector('.quality-menu');
            if (!qualityMenu) return;

            qualityMenu.querySelectorAll('.quality-option').forEach(item => {
                if (item.dataset.quality === actualQuality) {
                    item.classList.add('playing');
                } else {
                    item.classList.remove('playing');
                }
            });
        }

        updateQualityButtonDisplay(topText, bottomText) {
            const selectedQualityEl = this.api.container.querySelector('.selected-quality');
            const currentQualityEl = this.api.container.querySelector('.current-quality');

            if (selectedQualityEl) selectedQualityEl.textContent = topText;
            if (currentQualityEl) currentQualityEl.textContent = bottomText;
        }

        getQualityLabel(quality) {
            const qualityLabels = {
                'highres': '4K',
                'hd2160': '4K',
                'hd1440': '2K',
                'hd1080': '1080p',
                'hd720': '720p',
                'large': '480p',
                'medium': '360p',
                'small': '240p',
                'tiny': '144p',
                'auto': 'Auto'
            };
            return qualityLabels[quality] || quality.toUpperCase();
        }

        getAvailableQualities() {
            return this.availableQualities;
        }

        getCurrentQuality() {
            if (!this.ytPlayer || !this.ytPlayer.getPlaybackQuality) return this.currentQuality;
            this.currentQuality = this.ytPlayer.getPlaybackQuality();
            return this.currentQuality;
        }

        setQuality(quality) {
            console.log('[YT Plugin] CSS Trick - Setting quality to:', quality);

            if (!this.ytPlayer) return;

            this.userQualityChoice = quality;
            this.currentQuality = quality;

            const iframe = this.ytPlayerContainer.querySelector('iframe');
            if (!iframe) return;

            // Map quality to iframe size that forces that quality
            const qualityToSize = {
                'tiny': { width: 200, height: 113 },      // 144p
                'small': { width: 320, height: 180 },     // 240p  
                'medium': { width: 480, height: 270 },    // 360p
                'large': { width: 640, height: 360 },     // 480p
                'hd720': { width: 1280, height: 720 },    // 720p
                'hd1080': { width: 1920, height: 1080 },  // 1080p
                'hd1440': { width: 2560, height: 1440 },  // 1440p
                'hd2160': { width: 3840, height: 2160 },  // 4K
                'default': { width: 1920, height: 1080 }  // Auto = 1080p max
            };

            const targetSize = qualityToSize[quality] || qualityToSize['hd720'];

            // Get actual container size
            const container = this.ytPlayerContainer;
            const containerWidth = container.offsetWidth;
            const containerHeight = container.offsetHeight;

            console.log('[YT Plugin] Container:', containerWidth, 'x', containerHeight);
            console.log('[YT Plugin] Target iframe:', targetSize.width, 'x', targetSize.height);

            // Calculate scale to fit target size into container
            const scaleX = containerWidth / targetSize.width;
            const scaleY = containerHeight / targetSize.height;
            const scale = Math.max(scaleX, scaleY); // Use larger scale to cover container

            console.log('[YT Plugin] Scale:', scale);

            // Set iframe to target size
            iframe.style.width = targetSize.width + 'px';
            iframe.style.height = targetSize.height + 'px';

            // Scale up with CSS transform to fill container
            iframe.style.transform = `scale(${scale})`;
            iframe.style.transformOrigin = 'top left';

            // Keep playlist queue intact when changing quality in playlist mode
            if (this.isPlaylistMode()) {
                this.ytPlayer.setPlaybackQuality(quality);
            } else {
                const currentTime = this.ytPlayer.getCurrentTime();
                const wasPlaying = this.ytPlayer.getPlayerState() === YT.PlayerState.PLAYING;

                this.ytPlayer.loadVideoById({
                    videoId: this.videoId,
                    startSeconds: currentTime,
                    suggestedQuality: quality
                });

                if (wasPlaying) {
                    setTimeout(() => {
                        this.ytPlayer.playVideo();
                        console.log('[YT Plugin] Auto-play');
                    }, 800);
                }
            }

            // Verify after 2 seconds
            setTimeout(() => {
                if (!this.ytPlayer) return;
                const actualQuality = this.ytPlayer.getPlaybackQuality();
                console.log('[YT Plugin] Quality AFTER trick:', actualQuality);

                if (actualQuality === quality || quality === 'default') {
                    console.log('[YT Plugin]  CSS TRICK WORKED!');
                } else {
                    console.log('[YT Plugin] Partially worked - got:', actualQuality);
                }
            }, 2000);

            this.updateQualityMenuActiveState(quality);
        }

        startBufferMonitoring() {
            if (this.bufferMonitorInterval) {
                clearInterval(this.bufferMonitorInterval);
            }

            let consecutiveBuffers = 0;
            let bufferingStartTime = null;
            let lastBufferTime = 0;
            let lastQualityDowngrade = 0;

            this.bufferMonitorInterval = setInterval(() => {
                if (!this.ytPlayer) return;

                try {
                    const state = this.ytPlayer.getPlayerState();
                    const currentTime = Date.now();

                    // Detect buffering
                    if (state === YT.PlayerState.BUFFERING) {
                        if (bufferingStartTime === null) {
                            bufferingStartTime = currentTime;

                            // Count consecutive buffers (within 45 seconds)
                            if (currentTime - lastBufferTime < 45000) {
                                consecutiveBuffers++;
                            } else {
                                consecutiveBuffers = 1;
                            }

                            lastBufferTime = currentTime;

                            if (this.api.player.options.debug) {
                                console.log('[YT Plugin] Buffer #' + consecutiveBuffers);
                            }
                        }

                        const bufferingDuration = currentTime - bufferingStartTime;
                        const timeSinceLastDowngrade = currentTime - lastQualityDowngrade;

                        // Only intervene if:
                        // - 4+ buffers in 45 seconds, OR
                        // - Single buffer lasts 3+ seconds
                        // - AND at least 10 seconds since last downgrade (prevent loops)
                        if ((consecutiveBuffers >= 4 || bufferingDuration > 3000) && timeSinceLastDowngrade > 10000) {

                            // Only auto-reduce in AUTO mode
                            if (this.userQualityChoice === 'auto' || this.userQualityChoice === 'default') {
                                const currentQuality = this.ytPlayer.getPlaybackQuality();
                                const availableQualities = this.ytPlayer.getAvailableQualityLevels();

                                if (this.api.player.options.debug) {
                                    console.log('[YT Plugin] Excessive buffering - attempting quality reduction');
                                    console.log('[YT Plugin] Current:', currentQuality);
                                    console.log('[YT Plugin] Available:', availableQualities);
                                }

                                // Quality hierarchy (highest to lowest)
                                const qualityLevels = ['highres', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
                                const currentIndex = qualityLevels.indexOf(currentQuality);

                                // Go down 2 levels for noticeable improvement
                                if (currentIndex !== -1 && currentIndex < qualityLevels.length - 2) {
                                    const lowerQuality = qualityLevels[currentIndex + 2];

                                    if (availableQualities.includes(lowerQuality)) {
                                        if (this.api.player.options.debug) {
                                            console.log('[YT Plugin] Downgrading to:', lowerQuality);
                                        }

                                        // Set quality WITHOUT interrupting playback
                                        this.ytPlayer.setPlaybackQuality(lowerQuality);

                                        // Update tracking
                                        lastQualityDowngrade = currentTime;
                                        consecutiveBuffers = 0;
                                        bufferingStartTime = null;

                                        // Update UI
                                        setTimeout(() => {
                                            const actualQuality = this.ytPlayer.getPlaybackQuality();
                                            const qualityLabel = this.getQualityLabel(actualQuality);
                                            this.updateQualityButtonDisplay('Auto', qualityLabel);
                                        }, 1000);
                                    }
                                } else {
                                    if (this.api.player.options.debug) {
                                        console.log('[YT Plugin] Already at lowest quality');
                                    }
                                }
                            }
                        }

                    } else if (state === YT.PlayerState.PLAYING) {
                        // Reset buffering timer
                        bufferingStartTime = null;

                        // Gradually reduce counter during smooth playback (every 15 seconds)
                        if (consecutiveBuffers > 0) {
                            setTimeout(() => {
                                if (this.ytPlayer && this.ytPlayer.getPlayerState() === YT.PlayerState.PLAYING) {
                                    consecutiveBuffers = Math.max(0, consecutiveBuffers - 1);
                                    if (this.api.player.options.debug) {
                                        console.log('[YT Plugin]  Smooth playback - buffer count reduced to:', consecutiveBuffers);
                                    }
                                }
                            }, 15000);
                        }
                    }

                } catch (error) {
                    if (this.api.player.options.debug) {
                        console.error('[YT Plugin] Error in buffer monitoring:', error);
                    }
                }
            }, 500); // Check every 500ms
        }

        // ===== SUBTITLE METHODS =====

        /**
         * Load available captions and create subtitle control
         */
        loadAvailableCaptions() {
            if (!this.ytPlayer || !this.options.enableCaptions) return;

            if (this.subtitlesMenuCreated) {
                if (this.api.player.options.debug) console.log('[YT Plugin] Subtitles menu already created');
                return;
            }

            try {
                let captionModule = null;
                try {
                    captionModule = this.ytPlayer.getOption('captions', 'tracklist');
                    if (this.api.player.options.debug) console.log('[YT Plugin] Captions tracklist:', captionModule);
                } catch (e) {
                    if (this.api.player.options.debug) console.log('[YT Plugin] Captions module error:', e.message);
                }

                if (captionModule && Array.isArray(captionModule) && captionModule.length > 0) {
                    this.availableCaptions = captionModule.map((track, index) => {
                        const isAutomatic = track.kind === 'asr' || track.isautomatic || track.kind === 'auto';
                        const languageName = track.languageName || track.displayName || track.name?.simpleText || track.languageCode || 'Unknown';
                        return {
                            index: index,
                            languageCode: track.languageCode || track.vssid || track.id,
                            languageName: isAutomatic ? `${languageName} (Auto)` : languageName,
                            label: isAutomatic ? `${languageName} (Auto)` : languageName,
                            isAutomatic: isAutomatic
                        };
                    });

                    if (this.api.player.options.debug) console.log('[YT Plugin]  Captions loaded:', this.availableCaptions);
                    this.createSubtitlesControl();
                    this.subtitlesMenuCreated = true;

                } else if (this.captionCheckAttempts < 5) {
                    this.captionCheckAttempts++;
                    if (this.api.player.options.debug) console.log(`[YT Plugin] Retry caption load (${this.captionCheckAttempts}/5)`);
                    setTimeout(() => this.loadAvailableCaptions(), 1000);

                } else {
                    if (this.api.player.options.debug) console.log('[YT Plugin] No tracklist - creating basic control');
                    this.availableCaptions = [];
                    this.createSubtitlesControl();
                    this.subtitlesMenuCreated = true;
                }

            } catch (error) {
                if (this.api.player.options.debug) console.error('[YT Plugin] Error loading captions:', error);
                this.createSubtitlesControl();
                this.subtitlesMenuCreated = true;
            }
        }

        /**
         * Create subtitle control in the control bar
         */
        createSubtitlesControl() {
            let subtitlesControl = this.api.container.querySelector('.subtitles-control');
            if (subtitlesControl) {
                if (this.api.player.options.debug) console.log('[YT Plugin] Subtitles control exists - updating menu');
                this.buildSubtitlesMenu();
                return;
            }

            const controlsRight = this.api.container.querySelector('.controls-right');
            if (!controlsRight) return;

            const subtitlesHTML = `
        <div class="subtitles-control">
            <button class="control-btn subtitles-btn" data-tooltip="Subtitles">
                <span class="icon">CC</span>
            </button>
            <div class="subtitles-menu"></div>
        </div>
    `;

            const qualityControl = controlsRight.querySelector('.quality-control');
            if (qualityControl) {
                qualityControl.insertAdjacentHTML('beforebegin', subtitlesHTML);
            } else {
                const fullscreenBtn = controlsRight.querySelector('.fullscreen-btn');
                if (fullscreenBtn) {
                    fullscreenBtn.insertAdjacentHTML('beforebegin', subtitlesHTML);
                } else {
                    controlsRight.insertAdjacentHTML('beforeend', subtitlesHTML);
                }
            }

            if (this.api.player.options.debug) console.log('[YT Plugin] Subtitles control created');
            this.buildSubtitlesMenu();
            this.bindSubtitlesButton();
            this.startCaptionStateMonitoring();
        }

        /**
         * Build the subtitles menu
         */
        buildSubtitlesMenu() {
            const subtitlesMenu = this.api.container.querySelector('.subtitles-menu');
            if (!subtitlesMenu) return;

            subtitlesMenu.innerHTML = '';

            // Off option
            const offOption = document.createElement('div');
            offOption.className = 'subtitles-option';
            offOption.textContent = 'Off';
            offOption.dataset.id = 'off';
            offOption.addEventListener('click', (e) => {
                e.stopPropagation();
                this.disableCaptions();
                this.updateMenuSelection('off');
                subtitlesMenu.classList.remove('show');
            });
            subtitlesMenu.appendChild(offOption);

            // If captions are available
            if (this.availableCaptions.length > 0) {
                // Add original languages
                this.availableCaptions.forEach((caption, index) => {
                    const option = document.createElement('div');
                    option.className = 'subtitles-option';
                    option.textContent = caption.label;
                    option.dataset.id = `caption-${index}`;
                    option.addEventListener('click', (e) => {
                        e.stopPropagation();
                        this.setCaptionTrack(caption.languageCode);
                        this.updateMenuSelection(`caption-${index}`);
                        subtitlesMenu.classList.remove('show');
                    });
                    subtitlesMenu.appendChild(option);
                });
            }

            // Always add Auto-generated option (with or without tracklist)
            const autoOption = document.createElement('div');
            autoOption.className = 'subtitles-option';
            autoOption.textContent = 'Auto-generated';
            autoOption.dataset.id = 'auto';
            autoOption.addEventListener('click', (e) => {
                e.stopPropagation();
                this.enableAutoCaptions();
                this.updateMenuSelection('auto');
                subtitlesMenu.classList.remove('show');
            });
            subtitlesMenu.appendChild(autoOption);

            // Always add Auto-translate (both with and without tracklist)
            const translateOption = document.createElement('div');
            translateOption.className = 'subtitles-option translate-option';
            translateOption.textContent = 'Auto-translate';
            translateOption.dataset.id = 'translate';
            translateOption.addEventListener('click', (e) => {
                e.stopPropagation();
                this.showTranslationMenu();
            });
            subtitlesMenu.appendChild(translateOption);
        }

        /**
         * Show translation menu (submenu)
         */
        showTranslationMenu() {
            if (this.api.player.options.debug) console.log('[YT Plugin] showTranslationMenu called');

            const subtitlesMenu = this.api.container.querySelector('.subtitles-menu');
            if (!subtitlesMenu) return;

            // Clear and rebuild with translation languages
            subtitlesMenu.innerHTML = '';

            // Back option
            const backOption = document.createElement('div');
            backOption.className = 'subtitles-option back-option';
            backOption.innerHTML = '← Back';
            backOption.addEventListener('click', (e) => {
                e.stopPropagation();
                if (this.api.player.options.debug) console.log('[YT Plugin] Back clicked');
                this.buildSubtitlesMenu();
            });
            subtitlesMenu.appendChild(backOption);

            // Add translation languages
            const translationLanguages = this.getTopTranslationLanguages();
            translationLanguages.forEach(lang => {
                const option = document.createElement('div');
                option.className = 'subtitles-option';
                option.textContent = lang.name;
                option.dataset.id = `translate-${lang.code}`;
                option.dataset.langcode = lang.code;

                if (this.api.player.options.debug) console.log('[YT Plugin] Creating option for:', lang.name, lang.code);

                option.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (this.api.player.options.debug) console.log('[YT Plugin] Language clicked:', lang.code, lang.name);
                    if (this.api.player.options.debug) console.log('[YT Plugin] this:', this);
                    if (this.api.player.options.debug) console.log('[YT Plugin] About to call setTranslatedCaptions with:', lang.code);

                    const result = this.setTranslatedCaptions(lang.code);

                    if (this.api.player.options.debug) console.log('[YT Plugin] setTranslatedCaptions returned:', result);

                    this.updateMenuSelection(`translate-${lang.code}`);
                    subtitlesMenu.classList.remove('show');

                    // Return to main menu
                    setTimeout(() => this.buildSubtitlesMenu(), 300);
                });

                subtitlesMenu.appendChild(option);
            });

            if (this.api.player.options.debug) console.log('[YT Plugin] Translation menu built with', translationLanguages.length, 'languages');
        }

        /**
         * Update selection in the menu
         */
        updateMenuSelection(selectedId) {
            const subtitlesMenu = this.api.container.querySelector('.subtitles-menu');
            if (!subtitlesMenu) return;

            // Remove all selections
            subtitlesMenu.querySelectorAll('.subtitles-option').forEach(option => {
                option.classList.remove('selected');
            });

            // Add selection to current option
            const selectedOption = subtitlesMenu.querySelector(`[data-id="${selectedId}"]`);
            if (selectedOption) {
                selectedOption.classList.add('selected');
            }

            // Update button state
            const subtitlesBtn = this.api.container.querySelector('.subtitles-btn');
            if (subtitlesBtn) {
                if (selectedId === 'off') {
                    subtitlesBtn.classList.remove('active');
                } else {
                    subtitlesBtn.classList.add('active');
                }
            }
        }

        /**
         * Bind subtitle button (toggle)
         */
        bindSubtitlesButton() {
            const subtitlesBtn = this.api.container.querySelector('.subtitles-btn');
            if (!subtitlesBtn) return;

            const newBtn = subtitlesBtn.cloneNode(true);
            subtitlesBtn.parentNode.replaceChild(newBtn, subtitlesBtn);

            newBtn.addEventListener('click', (e) => {
                e.stopPropagation();

                // Toggle: if active disable, otherwise enable first available
                if (this.captionsEnabled) {
                    this.disableCaptions();
                    this.updateMenuSelection('off');
                } else {
                    if (this.availableCaptions.length > 0) {
                        const firstCaption = this.availableCaptions[0];
                        this.setCaptionTrack(firstCaption.languageCode);
                        this.updateMenuSelection('caption-0');
                    } else {
                        this.enableAutoCaptions();
                        this.updateMenuSelection('auto');
                    }
                }
            });
        }

        /**
         * Set a specific caption track
         */
        setCaptionTrack(languageCode) {
            if (!this.ytPlayer) return false;

            try {
                this.ytPlayer.setOption('captions', 'track', { languageCode: languageCode });
                this.ytPlayer.loadModule('captions');

                this.captionsEnabled = true;
                this.currentCaption = languageCode;
                this.currentTranslation = null;

                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Caption track set:', languageCode);
                }

                return true;
            } catch (error) {
                if (this.api.player.options.debug) {
                    console.error('[YT Plugin] Error setting caption track:', error);
                }
                return false;
            }
        }

        /**
         * Set automatic translation
         */
        setTranslatedCaptions(translationLanguageCode) {
            if (this.api.player.options.debug) console.log('[YT Plugin] setTranslatedCaptions called with:', translationLanguageCode);

            if (!this.ytPlayer) {
                if (this.api.player.options.debug) console.error('[YT Plugin] ytPlayer not available');
                return false;
            }

            try {
                if (this.api.player.options.debug) console.log('[YT Plugin] Available captions:', this.availableCaptions);

                if (this.availableCaptions.length > 0) {
                    // WITH TRACKLIST: Use first available caption as base
                    const baseLanguageCode = this.availableCaptions[0].languageCode;
                    if (this.api.player.options.debug) console.log('[YT Plugin] Using base language:', baseLanguageCode);

                    this.ytPlayer.setOption('captions', 'track', {
                        'languageCode': baseLanguageCode,
                        'translationLanguage': {
                            'languageCode': translationLanguageCode
                        }
                    });
                } else {
                    // WITHOUT TRACKLIST: Get current auto-generated track
                    if (this.api.player.options.debug) console.log('[YT Plugin] No tracklist - getting auto-generated track');

                    let currentTrack = null;
                    try {
                        currentTrack = this.ytPlayer.getOption('captions', 'track');
                        if (this.api.player.options.debug) console.log('[YT Plugin] Current track:', currentTrack);
                    } catch (e) {
                        if (this.api.player.options.debug) console.log('[YT Plugin] Could not get current track:', e.message);
                    }

                    if (currentTrack && currentTrack.languageCode) {
                        // Use auto-generated language as base
                        if (this.api.player.options.debug) console.log('[YT Plugin] Using auto-generated language:', currentTrack.languageCode);

                        this.ytPlayer.setOption('captions', 'track', {
                            'languageCode': currentTrack.languageCode,
                            'translationLanguage': {
                                'languageCode': translationLanguageCode
                            }
                        });
                    } else {
                        // Fallback: try with 'en' as base
                        if (this.api.player.options.debug) console.log('[YT Plugin] Fallback: using English as base');

                        this.ytPlayer.setOption('captions', 'track', {
                            'languageCode': 'en',
                            'translationLanguage': {
                                'languageCode': translationLanguageCode
                            }
                        });
                    }
                }

                this.captionsEnabled = true;
                this.currentTranslation = translationLanguageCode;

                if (this.api.player.options.debug) console.log('[YT Plugin]  Translation applied');

                return true;
            } catch (error) {
                if (this.api.player.options.debug) console.error('[YT Plugin] Error setting translation:', error);
                return false;
            }
        }

        /**
         * Get language name from code
         */
        getLanguageName(languageCode) {
            const languages = this.getTopTranslationLanguages();
            const lang = languages.find(l => l.code === languageCode);
            return lang ? lang.name : languageCode;
        }

        /**
         * Check initial caption state
         */
        checkInitialCaptionState() {
            setTimeout(() => {
                try {
                    const currentTrack = this.ytPlayer.getOption('captions', 'track');

                    if (currentTrack && currentTrack.languageCode) {
                        this.captionsEnabled = true;

                        // verify if translation is active
                        if (currentTrack.translationLanguage) {
                            this.currentTranslation = currentTrack.translationLanguage.languageCode;

                            // when translation is active, set currentCaption to null
                            this.updateMenuSelection('auto');

                            // specify translation submenu selection after a short delay
                            setTimeout(() => {
                                const translationMenu = this.api.container.querySelector('.translation-menu');
                                if (translationMenu) {
                                    translationMenu.querySelectorAll('.subtitles-option').forEach(option => {
                                        option.classList.remove('selected');
                                    });

                                    const selectedTranslation = translationMenu.querySelector(`[data-id="translate-${this.currentTranslation}"]`);
                                    if (selectedTranslation) {
                                        selectedTranslation.classList.add('selected');
                                    }
                                }
                            }, 100);
                        } else {
                            // find current caption track index
                            const captionIndex = this.availableCaptions.findIndex(
                                cap => cap.languageCode === currentTrack.languageCode
                            );

                            if (captionIndex >= 0) {
                                this.currentCaption = currentTrack.languageCode;
                                this.updateMenuSelection(`caption-${captionIndex}`);
                            } else {
                                // Not found in list, treat as auto-generated
                                this.updateMenuSelection('auto');
                            }
                        }

                        // activate button
                        const subtitlesBtn = this.api.container.querySelector('.subtitles-btn');
                        if (subtitlesBtn) {
                            subtitlesBtn.classList.add('active');
                        }
                    } else {
                        this.updateMenuSelection('off');
                    }
                } catch (e) {
                    this.updateMenuSelection('off');
                }
            }, 2000);
        }

        /**
         * Monitor caption state
         */
        startCaptionStateMonitoring() {
            if (this.captionStateCheckInterval) {
                clearInterval(this.captionStateCheckInterval);
            }

            this.captionStateCheckInterval = setInterval(() => {
                try {
                    const currentTrack = this.ytPlayer.getOption('captions', 'track');
                    const wasEnabled = this.captionsEnabled;
                    this.captionsEnabled = !!(currentTrack && currentTrack.languageCode);

                    if (wasEnabled !== this.captionsEnabled) {
                        const subtitlesBtn = this.api.container.querySelector('.subtitles-btn');
                        if (subtitlesBtn) {
                            if (this.captionsEnabled) {
                                subtitlesBtn.classList.add('active');

                                // update current caption/translation
                                if (currentTrack.translationLanguage) {
                                    this.currentTranslation = currentTrack.translationLanguage.languageCode;
                                    this.updateMenuSelection(`translate-${this.currentTranslation}`);
                                } else {
                                    const captionIndex = this.availableCaptions.findIndex(
                                        cap => cap.languageCode === currentTrack.languageCode
                                    );
                                    if (captionIndex >= 0) {
                                        this.updateMenuSelection(`caption-${captionIndex}`);
                                    } else {
                                        this.updateMenuSelection('auto');
                                    }
                                }
                            } else {
                                subtitlesBtn.classList.remove('active');
                                this.updateMenuSelection('off');
                            }
                        }
                    }
                } catch (e) {
                    // Ignore errors
                }
            }, 1000);
        }

        updateSubtitlesMenuActiveState() {
            const subtitlesMenu = this.api.container.querySelector('.subtitles-menu');
            if (!subtitlesMenu) return;

            // Use 'selected' class (NOT 'active' - that causes repopulation)
            subtitlesMenu.querySelectorAll('.subtitles-option').forEach(item => {
                item.classList.remove('selected');
            });

            subtitlesMenu.querySelectorAll('.subtitles-option').forEach(item => {
                const itemTrack = item.dataset.track;

                if (!this.captionsEnabled && itemTrack === 'off') {
                    item.classList.add('selected');
                } else if (this.captionsEnabled && itemTrack === String(this.currentCaption)) {
                    item.classList.add('selected');
                } else if (this.captionsEnabled && itemTrack === 'auto' && this.currentCaption === null) {
                    item.classList.add('selected');
                }
            });
        }

        /**
         * Enable specific caption track
         * @param {number} trackIndex - Index of the caption track
         */
        setCaptions(trackIndex) {
            if (!this.ytPlayer) return false;

            try {
                const track = this.availableCaptions[trackIndex];
                if (!track) return false;

                this.ytPlayer.setOption('captions', 'track', { languageCode: track.languageCode });
                this.captionsEnabled = true;

                const subtitlesBtn = this.api.container.querySelector('.subtitles-btn');
                if (subtitlesBtn) subtitlesBtn.classList.add('active');
                this.updateSubtitlesMenuActiveState();

                if (this.api.player.options.debug) console.log('[YT Plugin] Captions enabled:', track.label);
                return true;
            } catch (error) {
                if (this.api.player.options.debug) console.error('[YT Plugin] Error enabling captions:', error);
                return false;
            }
        }

        /**
         * Enable automatic captions (when no tracklist available)
         */
        enableAutoCaptions() {
            if (!this.ytPlayer) return false;

            try {
                this.ytPlayer.setOption('captions', 'reload', true);
                this.ytPlayer.loadModule('captions');
                this.captionsEnabled = true;

                const subtitlesBtn = this.api.container.querySelector('.subtitles-btn');
                if (subtitlesBtn) subtitlesBtn.classList.add('active');
                this.updateSubtitlesMenuActiveState();

                if (this.api.player.options.debug) console.log('[YT Plugin] Auto captions enabled');
                return true;
            } catch (error) {
                if (this.api.player.options.debug) console.error('[YT Plugin] Error enabling auto captions:', error);
                return false;
            }
        }

        /**
         * Disable captions
         */
        disableCaptions() {
            if (!this.ytPlayer) return false;

            try {
                this.ytPlayer.unloadModule('captions');
                this.captionsEnabled = false;
                this.currentCaption = null;

                const subtitlesBtn = this.api.container.querySelector('.subtitles-btn');
                if (subtitlesBtn) subtitlesBtn.classList.remove('active');

                this.updateSubtitlesMenuActiveState();

                return true;
            } catch (error) {
                if (this.options.debug) console.error('[YT Plugin] Error:', error);
                return false;
            }
        }

        /**
         * Toggle captions on/off
         */
        toggleCaptions() {
            if (this.captionsEnabled) {
                return this.disableCaptions();
            } else {
                // If there are tracks, enable the first one, otherwise enable auto captions
                if (this.availableCaptions.length > 0) {
                    return this.setCaptions(0);
                } else {
                    return this.enableAutoCaptions();
                }
            }
        }

        getAvailableCaptions() {
            return this.availableCaptions;
        }

        /**
         * Hide controls specifically for YouTube player
         * Bypasses the video.paused check in hideControlsNow()
         */
        hideControlsForYouTube() {
            if (this.api.player.options.debug) {
                console.log('hideControlsForYouTube() called');
            }
            // Check mouse over controls (same as player)
            const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
            if (this.api.player.mouseOverControls && !isTouchDevice) {
                if (this.api.player.options.debug) {
                    console.log('   Not hiding - mouse still over controls');
                }
                return;
            }

            // control the youtube status directly to allow hiding controls even when the video is paused (e.g. members-only paused state)
            if (this.ytPlayer) {
                const ytState = this.ytPlayer.getPlayerState();
                // If YouTube is paused, do not hide controls
                if (ytState === 2) { // YT.PlayerState.PAUSED
                    if (this.api.player.options.debug) {
                        console.log('   Not hiding - YouTube player is paused');
                    }
                    return;
                }
            }

            // hide controls
            if (this.api.controls) {
                if (this.api.player.options.debug) {
                    console.log('    Hiding controls...');
                }
                this.api.controls.classList.remove('show');

                // Remove has-controls class from container
                if (this.api.container) {
                    this.api.container.classList.remove('has-controls');
                }

                // Update controlbar height
                if (this.api.player.updateControlbarHeight) {
                    this.api.player.updateControlbarHeight();
                }

                // Update watermark position
                if (this.api.player.updateWatermarkPosition) {
                    this.api.player.updateWatermarkPosition();
                }

                // Hide title overlay (if not persistent)
                if (this.api.player.options.showTitleOverlay && !this.api.player.options.persistentTitle) {
                    if (this.api.player.hideTitleOverlay) {
                        this.api.player.hideTitleOverlay();
                    }
                }

                // Hide cursor
                if (this.api.player.hideCursor) {
                    this.api.player.hideCursor();
                } else if (this.api.container) {
                    // Fallback: hide cursor directly
                    this.api.container.classList.add('hide-cursor');
                }
                if (this.api.player.options.debug) {
                    console.log('    Controls hidden successfully');
                }
            }
        }

        /**
         * Reset YouTube auto-hide timer (called on mouse move)
         */
        resetYouTubeAutoHideTimer() {
            // delete timer if set
            if (this.youtubeAutoHideTimer) {
                clearTimeout(this.youtubeAutoHideTimer);
                this.youtubeAutoHideTimer = null;
                if (this.api.player.options.debug) {
                    console.log('YouTube timer reset (mouse moved)');
                }
            }

            // check mouse over controls (same as player) - if mouse is on controls, do not start timer
            const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
            if (this.api.player.mouseOverControls && !isTouchDevice) {
                if (this.api.player.options.debug) {
                    console.log('Not starting timer - mouse on controls');
                }
                return;
            }

            // check YouTube player state to allow timer even when video is paused (e.g. members-only paused state)
            if (this.ytPlayer) {
                const ytState = this.ytPlayer.getPlayerState();
                // do not start timer if YouTube is paused or unstarted (e.g. members-only paused state)
                if (ytState === 2 || ytState === -1) { // PAUSED or UNSTARTED
                    if (this.api.player.options.debug) {
                        console.log('Not starting timer - YouTube paused/unstarted');
                    }
                    return;
                }
            }

            // start new timer
            if (this.api.player.options.debug) {
                console.log('Starting new YouTube timer');
            }

            this.youtubeAutoHideTimer = setTimeout(() => {
                if (this.api.player.options.debug) {
                    console.log('YouTube timer expired (after mouse move)');
                }
                this.hideControlsForYouTube();
            }, this.api.player.options.autoHideDelay || 3000);
        }

        // ===== PLAYER EVENT HANDLERS =====

        onPlayerStateChange(event) {
            const states = {
                '-1': 'UNSTARTED',
                '0': 'ENDED',
                '1': 'PLAYING',
                '2': 'PAUSED',
                '3': 'BUFFERING',
                '5': 'CUED'
            };

            if (this.api.player.options.debug)
                console.log('YT Plugin State:', states[event.data], event.data);

            // Suppress programmatic PAUSED event triggered while stopping a Short's native loop
            if (event.data === YT.PlayerState.PAUSED && this.suppressNextPauseEvent) {
                this.suppressNextPauseEvent = false;
                if (this.suppressPauseTimer) {
                    clearTimeout(this.suppressPauseTimer);
                    this.suppressPauseTimer = null;
                }
                return;
            }

            // Sync playlist item metadata and buttons across playback transitions
            if (this.isPlaylistMode() && (event.data === YT.PlayerState.PLAYING || event.data === YT.PlayerState.CUED || event.data === YT.PlayerState.PAUSED)) {
                this.syncCurrentPlaylistVideoData();
            }

            // Immediately check for Short wrap-around when entering BUFFERING or PLAYING
            if ((event.data === YT.PlayerState.BUFFERING || event.data === YT.PlayerState.PLAYING) &&
                this.ytPlayer &&
                typeof this.ytPlayer.getCurrentTime === 'function' &&
                typeof this.ytPlayer.getDuration === 'function') {
                // Allow replay detection if the user manually restarts playback after simulated end
                if (event.data === YT.PlayerState.PLAYING && this.shortEndTriggered && !this.suppressNextPauseEvent) {
                    this.shortEndTriggered = false;
                    this.nativeEndedFired = false;
                }
                this.checkShortAutoLoopEnd(this.ytPlayer.getCurrentTime(), this.ytPlayer.getDuration());
            }

            // Handle auto-hide based on YouTube state
            if (event.data === YT.PlayerState.PAUSED) {
                // Don't show controls if native controls are active
                if (this.nativeControlsActive) {
                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin] Video paused but native controls active - not showing custom controls');
                    }
                    return; // Exit early
                }
                // Video paused: show controls and CANCEL timer
                if (this.api.player.showControlsNow) {
                    this.api.player.showControlsNow();
                }
                // Clear timer to prevent controls from disappearing
                if (this.api.player.autoHideTimer) {
                    clearTimeout(this.api.player.autoHideTimer);
                    this.api.player.autoHideTimer = null;
                }
                // Add CSS class
                if (this.api.container) {
                    this.api.container.classList.add('video-paused');
                }

                if (this.api.player.options.debug)
                    console.log('YT Plugin: Video paused - controls locked visible');
            }

            if (event.data === YT.PlayerState.PLAYING) {
                if (this.api.player.options.debug) {
                    console.log('PLAYING STATE HANDLER:');
                }
                if (this.api.container) {
                    this.api.container.classList.remove('video-paused');
                }

                if (this.api.player.options.autoHide && this.api.player.autoHideInitialized) {
                    if (this.api.player.options.debug) {
                        console.log('   - Auto-hide system is enabled and initialized');
                    }
                    if (this.api.player.showControlsNow) {
                        if (this.api.player.options.debug) {
                            console.log('   - Calling showControlsNow()');
                        }
                        this.api.player.showControlsNow();
                    }

                    // delete any existing timers to prevent conflicts
                    if (this.api.player.autoHideTimer) {
                        clearTimeout(this.api.player.autoHideTimer);
                        this.api.player.autoHideTimer = null;
                    }

                    if (this.youtubeAutoHideTimer) {
                        clearTimeout(this.youtubeAutoHideTimer);
                        this.youtubeAutoHideTimer = null;
                    }

                    // use a separate timer variable for YouTube auto-hide to avoid conflicts with the main player timer
                    if (this.api.player.options.debug) {
                        console.log('   - Starting YouTube plugin auto-hide timer (separate variable)');
                    }
                    this.youtubeAutoHideTimer = setTimeout(() => {
                        if (this.api.player.options.debug) {
                            console.log('   YouTube plugin timer expired!');
                        }
                        this.hideControlsForYouTube();
                    }, this.api.player.options.autoHideDelay || 3000);
                    if (this.api.player.options.debug) {
                        console.log('    YouTube timer started:', this.youtubeAutoHideTimer);
                    }
                }
                if (this.api.player.options.debug) {
                    console.log('PLAYING handler completed');
                }
            }

            // Handle when video fails to autoplay (stays in UNSTARTED)
            if (event.data === YT.PlayerState.UNSTARTED || event.data === -1) {
                // Show controls and block auto-hide
                if (this.api.player.showControlsNow) {
                    this.api.player.showControlsNow();
                }
                // Clear any active timer
                if (this.api.player.autoHideTimer) {
                    clearTimeout(this.api.player.autoHideTimer);
                    this.api.player.autoHideTimer = null;
                }

                if (this.api.player.options.debug)
                    console.log('YT Plugin: Video UNSTARTED (autoplay blocked?) - controls locked visible');
            }

            // Start timeout when video is unstarted
            if (event.data === YT.PlayerState.UNSTARTED || event.data === -1) {
                if (this.playAttemptTimeout) {
                    clearTimeout(this.playAttemptTimeout);
                }

                this.playAttemptTimeout = setTimeout(() => {
                    if (!this.ytPlayer) return;

                    const currentState = this.ytPlayer.getPlayerState();

                    // If video is unstarted after timeout, consider it restricted
                    if (currentState === YT.PlayerState.UNSTARTED || currentState === -1) {
                        if (this.api.player.options.debug)
                            console.log('YT Plugin: Video stuck in UNSTARTED - possibly members-only or restricted');

                        // Trigger ended event
                        this.api.triggerEvent('ended', {
                            reason: 'videorestrictedormembership',
                            state: currentState
                        });

                        // Show poster overlay if present
                        this.showPosterOverlay();

                        // Trigger custom event
                        this.api.triggerEvent('youtubepluginmembershiprestricted', {
                            videoId: this.videoId
                        });
                    }
                }, 15000); // 15 seconds timeout
            } else if (event.data === YT.PlayerState.PLAYING || event.data === YT.PlayerState.BUFFERING) {
                // Clear the timeout if video starts correctly
                if (this.playAttemptTimeout) {
                    clearTimeout(this.playAttemptTimeout);
                    this.playAttemptTimeout = null;
                }
            }

            // Get play/pause icons
            const playIcon = this.api.container.querySelector('.play-icon');
            const pauseIcon = this.api.container.querySelector('.pause-icon');

            // Get live badge
            const badge = this.api.container.querySelector('.live-badge');

            // Handle live stream ended
            if (this.isLiveStream && event.data === YT.PlayerState.ENDED) {
                if (this.api.player.options.debug)
                    console.log('YT Plugin: Live stream ended (player state ENDED)');
                this.handleLiveStreamEnded();
                return;
            }

            // Update live badge based on state
            if (this.isLiveStream && badge) {
                if (event.data === YT.PlayerState.PAUSED) {
                    // Orange when paused during live
                    badge.style.background = '#ff8800';
                    badge.textContent = 'LIVE';
                    badge.title = 'Livestreaming in Pause';
                    if (this.api.player.options.debug)
                        console.log('YT Plugin: Live paused');
                } else if (event.data === YT.PlayerState.PLAYING) {
                    // Red when playing (will be checked for de-sync below)
                    badge.style.background = '#ff0000';
                    badge.textContent = 'LIVE';
                    badge.title = 'Livestreaming';
                }
            }

            // Handle state changes
            switch (event.data) {
                case YT.PlayerState.PLAYING:
                    this.api.triggerEvent('played', {});
                    this.hideLoadingOverlay();

                    // Show pause icon, hide play icon
                    if (playIcon && pauseIcon) {
                        playIcon.classList.add('hidden');
                        pauseIcon.classList.remove('hidden');
                    }

                    if (this.availableQualities.length === 0) {
                        this.loadAvailableQualities();
                    }
                    break;

                case YT.PlayerState.PAUSED:
                case YT.PlayerState.CUED:
                case YT.PlayerState.UNSTARTED:
                    this.api.triggerEvent('paused', {});

                    // Show play icon, hide pause icon
                    if (playIcon && pauseIcon) {
                        playIcon.classList.remove('hidden');
                        pauseIcon.classList.add('hidden');
                    }
                    break;

                case YT.PlayerState.ENDED:
                    // Ignore intermediate playlist video endings so YouTube advances automatically
                    if (this.isPlaylistMode() && !this.isLastPlaylistItem()) {
                        this.resetEndDetectionState();
                        break;
                    }
                    if (this.shortEndTriggered) {
                        break;
                    }
                    this.nativeEndedFired = true;
                    this.wasNearEnd = false;
                    this.api.triggerEvent('ended', {});

                    // Show play icon for replay
                    if (playIcon && pauseIcon) {
                        playIcon.classList.remove('hidden');
                        pauseIcon.classList.add('hidden');
                    }
                    break;
            }
        }

        onPlaybackQualityChange(event) {
            this.currentQuality = event.data;
            if (this.api.player.options.debug) console.log('[YT Plugin] Quality changed to:', event.data);
            this.api.triggerEvent('youtubeplugin:qualitychanged', {
                quality: event.data,
                label: this.getQualityLabel(event.data)
            });
        }

        onPlayerError(event) {
            const errorCode = event.data;

            if (this.api.player.options.debug) {
                console.error('[YT Plugin] Player error:', errorCode);
            }

            // Error codes that indicate video is unavailable
            const unavailableErrors = [
                2,   // Invalid video ID
                5,   // HTML5 player error
                100, // Video not found / removed
                101, // Video not allowed to be played in embedded players (private/restricted)
                150  // Same as 101
            ];

            if (unavailableErrors.includes(errorCode)) {
                // Skip to the next item instead of ending the entire playlist
                if (this.isPlaylistMode() && !this.isLastPlaylistItem()) {
                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin] Playlist item unavailable, advancing to next video');
                    }
                    this.nextPlaylistVideo();
                } else {
                    if (this.api.player.options.debug) {
                        console.log('[YT Plugin] Video unavailable, triggering ended event');
                    }

                    // Trigger the ended event from your player API
                    this.api.triggerEvent('ended', {
                        reason: 'video_unavailable',
                        errorCode: errorCode
                    });

                    // Optional: show poster overlay again
                    this.showPosterOverlay();
                }
            }

            this.api.triggerEvent('youtubeplugin:error', {
                errorCode: errorCode,
                videoId: this.videoId,
                playlistId: this.playlistId
            });
        }

        // ===== PLAYER CONTROL SYNC =====

        syncControls() {
            if (this.api.player.options.debug) console.log('[YT Plugin] Syncing controls');

            // Override play method
            const originalPlay = this.player.play;
            this.player.play = () => {
                if (this.ytPlayer && this.ytPlayer.playVideo) {
                    this.ytPlayer.playVideo();
                } else {
                    originalPlay.call(this.player);
                }
            };

            // Override pause method
            const originalPause = this.player.pause;
            this.player.pause = () => {
                if (this.ytPlayer && this.ytPlayer.pauseVideo) {
                    this.ytPlayer.pauseVideo();
                } else {
                    originalPause.call(this.player);
                }
            };

            // Override playlist navigation methods when playing a YouTube playlist
            const originalNextVideo = this.player.nextVideo;
            this.player.nextVideo = () => {
                if (this.isPlaylistMode()) {
                    return this.nextPlaylistVideo();
                }
                return originalNextVideo ? originalNextVideo.call(this.player) : false;
            };

            const originalPrevVideo = this.player.prevVideo;
            this.player.prevVideo = () => {
                if (this.isPlaylistMode()) {
                    return this.previousPlaylistVideo();
                }
                return originalPrevVideo ? originalPrevVideo.call(this.player) : false;
            };

            // Override seek method
            const originalSetCurrentTime = this.player.setCurrentTime;
            this.player.seek = (time) => {
                this.lastSeekTimestamp = Date.now();
                this.wasNearEnd = false;
                if (this.ytPlayer && this.ytPlayer.seekTo) {
                    this.ytPlayer.seekTo(time, true);
                } else if (originalSetCurrentTime) {
                    originalSetCurrentTime.call(this.player, time);
                }
            };

            const originalSeek = this.player.seek;
            this.player.seek = (time) => {
                this.lastSeekTimestamp = Date.now();
                this.wasNearEnd = false;
                if (this.ytPlayer && this.ytPlayer.seekTo) {
                    this.ytPlayer.seekTo(time, true);
                } else if (originalSeek) {
                    originalSeek.call(this.player, time);
                }
            };

            // Ensure setCurrentTime also works
            this.player.setCurrentTime = (time) => {
                this.lastSeekTimestamp = Date.now();
                this.wasNearEnd = false;
                if (this.ytPlayer && this.ytPlayer.seekTo) {
                    this.ytPlayer.seekTo(time, true);
                } else if (originalSetCurrentTime) {
                    originalSetCurrentTime.call(this.player, time);
                }
            };

            // Override volume control
            const originalUpdateVolume = this.player.updateVolume;
            this.player.updateVolume = (value) => {
                if (this.ytPlayer && this.ytPlayer.setVolume) {
                    const volume = Math.max(0, Math.min(100, value));
                    this.ytPlayer.setVolume(volume);

                    if (this.api.player.volumeSlider) {
                        this.api.player.volumeSlider.value = volume;
                    }

                    this.api.container.style.setProperty('--player-volume-fill', `${volume}%`);

                    if (volume > 0 && this.ytPlayer.isMuted && this.ytPlayer.isMuted()) {
                        this.ytPlayer.unMute();
                        this.updateMuteButtonState(false);
                    } else if (volume === 0 && this.ytPlayer.isMuted && !this.ytPlayer.isMuted()) {
                        this.ytPlayer.mute();
                        this.updateMuteButtonState(true);
                    } else {
                        this.updateMuteButtonState(volume === 0);
                    }

                    if (this.api.player.updateVolumeTooltip) {
                        this.api.player.updateVolumeTooltip();
                    }
                } else {
                    originalUpdateVolume.call(this.player, value);
                }
            };

            // Override mute toggle
            const originalToggleMute = this.player.toggleMute;
            this.player.toggleMute = () => {
                if (this.ytPlayer && this.ytPlayer.isMuted) {
                    const isMuted = this.ytPlayer.isMuted();
                    if (isMuted) {
                        this.ytPlayer.unMute();
                    } else {
                        this.ytPlayer.mute();
                    }
                    this.updateMuteButtonState(!isMuted);

                    if (!isMuted) {
                        this.api.container.style.setProperty('--player-volume-fill', '0%');
                    } else {
                        const volume = this.ytPlayer.getVolume();
                        this.api.container.style.setProperty('--player-volume-fill', `${volume}%`);
                    }
                } else {
                    originalToggleMute.call(this.player);
                }
            };

            // Override progress bar seeking
            if (this.api.player.progressContainer) {
                const progressContainer = this.api.player.progressContainer;
                const newProgressContainer = progressContainer.cloneNode(true);
                progressContainer.parentNode.replaceChild(newProgressContainer, progressContainer);

                this.api.player.progressContainer = newProgressContainer;
                this.api.player.progressFilled = newProgressContainer.querySelector('.progress-filled');
                this.api.player.progressHandle = newProgressContainer.querySelector('.progress-handle');
                this.api.player.progressBuffer = newProgressContainer.querySelector('.progress-buffer');

                // Create tooltip for seek preview
                const seekTooltip = document.createElement('div');
                seekTooltip.className = 'yt-seek-tooltip';
                seekTooltip.style.cssText = `
            position: absolute;
            bottom: calc(100% + 10px);
            left: 0;
            background: rgba(28,28,28,0.95);
            color: #fff;
            padding: 6px 10px;
            border-radius: 3px;
            font-size: 13px;
            font-weight: 500;
            white-space: nowrap;
            pointer-events: none;
            visibility: hidden;
            z-index: 99999;
            box-shadow: 0 2px 8px rgba(0,0,0,0.3);
        `;
                newProgressContainer.appendChild(seekTooltip);

                // Format time function for tooltip
                const formatTimeForTooltip = (seconds) => {
                    if (!seconds || isNaN(seconds)) return '0:00';
                    const hrs = Math.floor(seconds / 3600);
                    const mins = Math.floor((seconds % 3600) / 60);
                    const secs = Math.floor(seconds % 60);
                    if (hrs > 0) {
                        return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
                    }
                    return `${mins}:${secs.toString().padStart(2, '0')}`;
                };

                let isSeeking = false;

                const handleSeek = (e) => {
                    if (!this.ytPlayer || !this.ytPlayer.getDuration()) return;

                    const rect = newProgressContainer.getBoundingClientRect();

                    // Support both mouse and touch events
                    const clientX = e.clientX !== undefined ? e.clientX :
                        (e.touches && e.touches[0] ? e.touches[0].clientX :
                            (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : 0));

                    const clickX = clientX - rect.left;
                    const percentage = Math.max(0, Math.min(1, clickX / rect.width));
                    const duration = this.ytPlayer.getDuration();
                    const targetTime = percentage * duration;

                    this.lastSeekTimestamp = Date.now();
                    this.wasNearEnd = false;
                    this.ytPlayer.seekTo(targetTime, true);

                    const progress = percentage * 100;
                    if (this.api.player.progressFilled) {
                        this.api.player.progressFilled.style.width = `${progress}%`;
                    }
                    if (this.api.player.progressHandle) {
                        this.api.player.progressHandle.style.left = `${progress}%`;
                    }
                };

                // MOUSE EVENTS
                newProgressContainer.addEventListener('mousedown', (e) => {
                    isSeeking = true;
                    handleSeek(e);
                });

                newProgressContainer.addEventListener('mousemove', (e) => {
                    if (isSeeking) {
                        handleSeek(e);
                    }

                    // Show tooltip with timestamp
                    if (!isSeeking && this.ytPlayer && this.ytPlayer.getDuration()) {
                        const rect = newProgressContainer.getBoundingClientRect();
                        const mouseX = e.clientX - rect.left;
                        const percentage = Math.max(0, Math.min(1, mouseX / rect.width));
                        const duration = this.ytPlayer.getDuration();
                        const time = percentage * duration;

                        seekTooltip.textContent = formatTimeForTooltip(time);
                        seekTooltip.style.left = `${mouseX}px`;
                        seekTooltip.style.visibility = 'visible';
                    }
                });

                newProgressContainer.addEventListener('mouseleave', () => {
                    seekTooltip.style.visibility = 'hidden';
                });

                document.addEventListener('mouseup', () => {
                    isSeeking = false;
                });

                // TOUCH EVENTS
                newProgressContainer.addEventListener('touchstart', (e) => {
                    e.preventDefault(); // scroll prevention during drag
                    isSeeking = true;
                    handleSeek(e);
                }, { passive: false });

                newProgressContainer.addEventListener('touchmove', (e) => {
                    e.preventDefault(); // scroll prevention during drag

                    if (isSeeking) {
                        handleSeek(e);
                    }

                    // Show tooltip with timestamp during touch
                    if (!isSeeking && this.ytPlayer && this.ytPlayer.getDuration()) {
                        const rect = newProgressContainer.getBoundingClientRect();
                        const touch = e.touches[0];
                        const touchX = touch.clientX - rect.left;
                        const percentage = Math.max(0, Math.min(1, touchX / rect.width));
                        const duration = this.ytPlayer.getDuration();
                        const time = percentage * duration;

                        seekTooltip.textContent = formatTimeForTooltip(time);
                        seekTooltip.style.left = `${touchX}px`;
                        seekTooltip.style.visibility = 'visible';
                    }
                }, { passive: false });

                newProgressContainer.addEventListener('touchend', () => {
                    isSeeking = false;
                    seekTooltip.style.visibility = 'hidden';
                });

                newProgressContainer.addEventListener('touchcancel', () => {
                    isSeeking = false;
                    seekTooltip.style.visibility = 'hidden';
                });

                // CLICK EVENT
                newProgressContainer.addEventListener('click', handleSeek);

                this.bindVolumeSlider();
            }

            // Time update interval
            if (this.timeUpdateInterval) {
                clearInterval(this.timeUpdateInterval);
            }

            this.timeUpdateInterval = setInterval(() => {
                if (this.ytPlayer && this.ytPlayer.getCurrentTime && this.ytPlayer.getDuration) {
                    const currentTime = this.ytPlayer.getCurrentTime();
                    const duration = this.ytPlayer.getDuration();

                    // Detect YouTube Shorts auto-loop when ENDED state is not emitted
                    const playerState = typeof this.ytPlayer.getPlayerState === 'function'
                        ? this.ytPlayer.getPlayerState()
                        : null;
                    if (playerState === YT.PlayerState.PLAYING || playerState === YT.PlayerState.BUFFERING) {
                        this.checkShortAutoLoopEnd(currentTime, duration);
                    }

                    if (this.api.player.progressFilled && duration) {
                        let progress;

                        // For live streams, always show progress at 100%
                        if (this.isLiveStream) {
                            progress = 100;
                        } else {
                            // For regular videos, calculate normally
                            progress = (currentTime / duration) * 100;

                            // Check if live badge exists = it's a live stream
                            const liveBadge = this.api.container.querySelector('.live-badge');
                            if (liveBadge) {
                                // Force 100% for live streams
                                progress = 100;
                            }
                        }

                        this.api.player.progressFilled.style.width = `${progress}%`;
                        if (this.api.player.progressHandle) {
                            this.api.player.progressHandle.style.left = `${progress}%`;
                        }
                    }

                    const currentTimeEl = this.api.container.querySelector('.current-time');
                    const durationEl = this.api.container.querySelector('.duration');

                    if (currentTimeEl) {
                        currentTimeEl.textContent = this.formatTime(currentTime);
                    }

                    if (durationEl && duration) {
                        durationEl.textContent = this.formatTime(duration);
                    }
                }
            }, 250);

            // Cursor sync interval - only if the option is true
            if (!this.options.showYouTubeUI && this.api.player.options.hideCursor) {
                if (this.cursorSyncInterval) {
                    clearInterval(this.cursorSyncInterval);
                }

                this.cursorSyncInterval = setInterval(() => {
                    if (this.api.controls) {
                        const controlsVisible = this.api.controls.classList.contains('show');

                        if (controlsVisible) {
                            // Controls are visible, show cursor
                            this.showCursor();
                        } else {
                            // Controls are hidden, hide cursor
                            this.hideCursor();
                        }
                    }
                }, 100); // Check every 100ms

                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Cursor sync enabled');
                }
            } else {
                // if cursor sync was previously enabled, clear it
                if (this.cursorSyncInterval) {
                    clearInterval(this.cursorSyncInterval);
                    this.cursorSyncInterval = null;
                    this.showCursor(); // Ensure cursor is visible
                }
            }
        }

        /**
         * Hide mouse cursor in YouTube player
         * Only works when showYouTubeUI is false (custom controls)
         */
        hideCursor() {
            if (this.options.showYouTubeUI) return;
            if (!this.api.player.options.hideCursor) return;

            // Update main container
            if (this.api.player && this.api.player.container) {
                this.api.player.container.classList.add('hide-cursor');
            }

            // Update overlay cursor as well!
            if (this.mouseMoveOverlay) {
                this.mouseMoveOverlay.style.cursor = 'none';
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Overlay cursor hidden');
                }
            }
        }

        /**
         * Show mouse cursor in YouTube player
         */
        showCursor() {
            // Update main container
            if (this.api.player && this.api.player.container) {
                this.api.player.container.classList.remove('hide-cursor');
            }

            // Update overlay cursor back to default!
            if (this.mouseMoveOverlay) {
                this.mouseMoveOverlay.style.cursor = 'default';
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin] Overlay cursor shown');
                }
            }
        }

        bindVolumeSlider() {
            const volumeSlider = this.api.container.querySelector('.volume-slider');
            if (!volumeSlider) return;

            const newVolumeSlider = volumeSlider.cloneNode(true);
            volumeSlider.parentNode.replaceChild(newVolumeSlider, volumeSlider);
            this.api.player.volumeSlider = newVolumeSlider;

            if (this.ytPlayer && this.ytPlayer.getVolume) {
                const initialVolume = this.ytPlayer.getVolume();
                newVolumeSlider.value = initialVolume;
                this.api.container.style.setProperty('--player-volume-fill', `${initialVolume}%`);
            }

            // VOLUME SLIDER DRAG SUPPORT
            let isDraggingVolume = false;

            // Handle volume changes with proper unmute logic
            newVolumeSlider.addEventListener('input', (e) => {
                const volume = parseFloat(e.target.value);
                if (this.ytPlayer && this.ytPlayer.setVolume) {
                    this.ytPlayer.setVolume(volume);
                    this.api.container.style.setProperty('--player-volume-fill', volume + '%');

                    // Always update mute button state correctly
                    if (volume > 0 && this.ytPlayer.isMuted && this.ytPlayer.isMuted()) {
                        this.ytPlayer.unMute();
                        this.updateMuteButtonState(false);
                    } else if (volume === 0 && this.ytPlayer.isMuted && !this.ytPlayer.isMuted()) {
                        this.ytPlayer.mute();
                        this.updateMuteButtonState(true);
                    } else {
                        // Update button state even when not changing mute status
                        this.updateMuteButtonState(volume === 0 || (this.ytPlayer.isMuted && this.ytPlayer.isMuted()));
                    }

                    // Update tooltip position during drag
                    if (this.api.player.updateVolumeTooltipPosition) {
                        this.api.player.updateVolumeTooltipPosition(volume / 100);
                    }

                    // Update tooltip text manually
                    const volumeTooltip = this.api.container.querySelector('.volume-tooltip');
                    if (volumeTooltip) {
                        volumeTooltip.textContent = Math.round(volume) + '%';
                    }
                }
            });

            // MOUSE DRAG - Start
            newVolumeSlider.addEventListener('mousedown', (e) => {
                isDraggingVolume = true;
                const volumeTooltip = this.api.container.querySelector('.volume-tooltip');
                if (volumeTooltip) {
                    volumeTooltip.classList.add('visible');
                }
            });

            // MOUSE DRAG - Move
            document.addEventListener('mousemove', (e) => {
                if (isDraggingVolume && newVolumeSlider) {
                    const rect = newVolumeSlider.getBoundingClientRect();
                    const clickX = e.clientX - rect.left;
                    const percentage = Math.max(0, Math.min(1, clickX / rect.width));
                    const volume = Math.round(percentage * 100);

                    newVolumeSlider.value = volume;

                    if (this.ytPlayer && this.ytPlayer.setVolume) {
                        this.ytPlayer.setVolume(volume);
                        this.api.container.style.setProperty('--player-volume-fill', volume + '%');

                        // Update mute state
                        if (volume > 0 && this.ytPlayer.isMuted && this.ytPlayer.isMuted()) {
                            this.ytPlayer.unMute();
                            this.updateMuteButtonState(false);
                        } else if (volume === 0) {
                            if (this.ytPlayer.isMuted && !this.ytPlayer.isMuted()) {
                                this.ytPlayer.mute();
                            }
                            this.updateMuteButtonState(true);
                        }

                        // Update tooltip
                        if (this.api.player.updateVolumeTooltipPosition) {
                            this.api.player.updateVolumeTooltipPosition(volume / 100);
                        }
                        const volumeTooltip = this.api.container.querySelector('.volume-tooltip');
                        if (volumeTooltip) {
                            volumeTooltip.textContent = volume + '%';
                        }
                    }
                }
            });

            // MOUSE DRAG - End
            document.addEventListener('mouseup', () => {
                if (isDraggingVolume) {
                    isDraggingVolume = false;
                    const volumeTooltip = this.api.container.querySelector('.volume-tooltip');
                    if (volumeTooltip) {
                        setTimeout(() => {
                            volumeTooltip.classList.remove('visible');
                        }, 300);
                    }
                }
            });

            // TOUCH DRAG - Start
            newVolumeSlider.addEventListener('touchstart', (e) => {
                isDraggingVolume = true;
                const volumeTooltip = this.api.container.querySelector('.volume-tooltip');
                if (volumeTooltip) {
                    volumeTooltip.classList.add('visible');
                }
            }, { passive: true });

            // TOUCH DRAG - Move
            newVolumeSlider.addEventListener('touchmove', (e) => {
                if (isDraggingVolume) {
                    const touch = e.touches[0];
                    const rect = newVolumeSlider.getBoundingClientRect();
                    const touchX = touch.clientX - rect.left;
                    const percentage = Math.max(0, Math.min(1, touchX / rect.width));
                    const volume = Math.round(percentage * 100);

                    newVolumeSlider.value = volume;

                    if (this.ytPlayer && this.ytPlayer.setVolume) {
                        this.ytPlayer.setVolume(volume);
                        this.api.container.style.setProperty('--player-volume-fill', volume + '%');

                        // Update mute state
                        if (volume > 0 && this.ytPlayer.isMuted && this.ytPlayer.isMuted()) {
                            this.ytPlayer.unMute();
                            this.updateMuteButtonState(false);
                        } else if (volume === 0) {
                            if (this.ytPlayer.isMuted && !this.ytPlayer.isMuted()) {
                                this.ytPlayer.mute();
                            }
                            this.updateMuteButtonState(true);
                        }

                        // Update tooltip
                        if (this.api.player.updateVolumeTooltipPosition) {
                            this.api.player.updateVolumeTooltipPosition(volume / 100);
                        }
                        const volumeTooltip = this.api.container.querySelector('.volume-tooltip');
                        if (volumeTooltip) {
                            volumeTooltip.textContent = volume + '%';
                        }
                    }
                }
            }, { passive: true });

            // TOUCH DRAG - End
            newVolumeSlider.addEventListener('touchend', () => {
                if (isDraggingVolume) {
                    isDraggingVolume = false;
                    const volumeTooltip = this.api.container.querySelector('.volume-tooltip');
                    if (volumeTooltip) {
                        setTimeout(() => {
                            volumeTooltip.classList.remove('visible');
                        }, 300);
                    }
                }
            }, { passive: true });

            // Update tooltip position on mousemove
            newVolumeSlider.addEventListener('mousemove', (e) => {
                const rect = newVolumeSlider.getBoundingClientRect();
                const mouseX = e.clientX - rect.left;
                const percentage = Math.max(0, Math.min(1, mouseX / rect.width));

                // Update tooltip position
                if (this.api.player.updateVolumeTooltipPosition) {
                    this.api.player.updateVolumeTooltipPosition(percentage);
                }

                // Update tooltip text to show value under mouse
                const volumeTooltip = this.api.container.querySelector('.volume-tooltip');
                if (volumeTooltip) {
                    volumeTooltip.textContent = Math.round(percentage * 100) + '%';
                }
            });

            // Show/hide tooltip on hover
            const volumeContainer = this.api.container.querySelector('.volume-container');
            if (volumeContainer) {
                volumeContainer.addEventListener('mouseenter', () => {
                    const volumeTooltip = this.api.container.querySelector('.volume-tooltip');
                    if (volumeTooltip) {
                        volumeTooltip.classList.add('visible');
                    }
                });

                volumeContainer.addEventListener('mouseleave', () => {
                    const volumeTooltip = this.api.container.querySelector('.volume-tooltip');
                    if (volumeTooltip) {
                        volumeTooltip.classList.remove('visible');
                    }
                });
            }

            if (this.api.player.options.debug) {
                console.log('[YT Plugin] Volume slider bound with tooltip events');
            }
        }

        updateMuteButtonState(isMuted) {
            const volumeIcon = this.api.container.querySelector('.volume-icon');
            const muteIcon = this.api.container.querySelector('.mute-icon');

            if (volumeIcon && muteIcon) {
                if (isMuted) {
                    volumeIcon.classList.add('hidden');
                    muteIcon.classList.remove('hidden');
                } else {
                    volumeIcon.classList.remove('hidden');
                    muteIcon.classList.add('hidden');
                }
            }
        }

        formatTime(seconds) {
            if (!seconds || isNaN(seconds)) return '0:00';

            const hours = Math.floor(seconds / 3600);
            const minutes = Math.floor((seconds % 3600) / 60);
            const secs = Math.floor(seconds % 60);

            if (hours > 0) {
                return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
            } else {
                return `${minutes}:${secs.toString().padStart(2, '0')}`;
            }
        }

        /**
         * Fetch video chapters from description using YouTube Data API v3
         * Uses localStorage for persistent caching
         */
        async fetchVideoChapters(videoId) {

            // Check if chapters display is enabled
            if (!this.options.showYoutubeChapters) {
                if (this.api.player.options.debug) {
                    console.log('YT Plugin: YouTube chapters display disabled by option');
                }
                return null;
            }

            // Check if API key and videoId are available
            if (!this.options.apiKey || !videoId) {
                if (this.api.player.options.debug) {
                    console.warn('YT Plugin: API Key and video ID required to fetch chapters');
                }
                return null;
            }

            // Check cache first (localStorage)
            const cached = this.getCachedChapters(videoId);
            if (cached) {
                if (this.api.player.options.debug) {
                    console.log('YT Plugin: Using cached chapters for', videoId);
                }
                return cached;
            }

            try {
                const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${videoId}&key=${this.options.apiKey}`;
                const response = await fetch(url);
                const data = await response.json();

                if (!data.items || data.items.length === 0) {
                    // Cache null result too to avoid repeated calls
                    this.setCachedChapters(videoId, null);
                    return null;
                }

                const description = data.items[0].snippet.description;
                const chapters = this.parseChaptersFromDescription(description);

                // Cache the result (even if null)
                this.setCachedChapters(videoId, chapters);

                if (this.api.player.options.debug) {
                    console.log('YT Plugin: Chapters fetched and cached:', chapters);
                }

                return chapters;
            } catch (error) {
                if (this.api.player.options.debug) {
                    console.error('YT Plugin: Error fetching chapters', error);
                }
                return null;
            }
        }

        /**
         * Get cached chapters from localStorage
         */
        getCachedChapters(videoId) {
            try {
                const key = this.cachePrefix + videoId;
                const cached = localStorage.getItem(key);

                if (!cached) return null;

                const data = JSON.parse(cached);
                const now = Date.now();

                // Check if cache is expired
                if (now - data.timestamp >= this.cacheExpiration) {
                    localStorage.removeItem(key);
                    if (this.api.player.options.debug) {
                        console.log('YT Plugin: Cache expired for', videoId);
                    }
                    return null;
                }

                return data.chapters;
            } catch (error) {
                if (this.api.player.options.debug) {
                    console.error('YT Plugin: Error reading cache', error);
                }
                return null;
            }
        }

        /**
         * Set cached chapters in localStorage
         */
        setCachedChapters(videoId, chapters) {
            try {
                const key = this.cachePrefix + videoId;
                const data = {
                    chapters: chapters,
                    timestamp: Date.now()
                };
                localStorage.setItem(key, JSON.stringify(data));

                if (this.api.player.options.debug) {
                    console.log('YT Plugin: Chapters cached for', videoId);
                }
            } catch (error) {
                if (this.api.player.options.debug) {
                    console.error('YT Plugin: Error writing cache', error);
                }
            }
        }

        /**
         * Parse chapters from video description
         * Validates YouTube chapter requirements: ≥3 chapters, starts at 0:00
         */
        parseChaptersFromDescription(description) {
            if (!description) return null;

            const chapters = [];

            // Regex for timestamps: 0:00, 00:00, 0:00:00
            // Matches both "0:00 Title" and "0:00 - Title"
            const timestampRegex = /^(\d{1,2}:\d{2}(?::\d{2})?)\s*[-–—]*\s*(.+)$/gm;

            let match;
            while ((match = timestampRegex.exec(description)) !== null) {
                const timeString = match[1].trim();
                const title = match[2].trim();

                // Skip if title is too short or empty
                if (!title || title.length < 2) continue;

                const seconds = this.parseTimeToSeconds(timeString);
                if (seconds !== null) {
                    chapters.push({
                        time: seconds,
                        title: title,
                        timeString: timeString
                    });
                }
            }

            // Sort by time
            chapters.sort((a, b) => a.time - b.time);

            // Validate: at least 3 chapters and first starts at 0:00
            if (chapters.length >= 3 && chapters[0].time === 0) {
                if (this.api.player.options.debug) {
                    console.log('[YT Plugin]  Found', chapters.length, 'valid chapters');
                }
                return chapters;
            }

            if (this.api.player.options.debug) {
                console.log('[YT Plugin] No valid chapters found (requires ≥3 chapters starting at 0:00)');
                console.log('[YT Plugin] Debug: Found', chapters.length, 'chapters, first time:', chapters[0]?.time);
            }
            return null;
        }

        /**
         * Parse time string to seconds
         */
        parseTimeToSeconds(timeString) {
            const parts = timeString.split(':').map(p => parseInt(p, 10));

            if (parts.some(p => isNaN(p))) return null;

            if (parts.length === 2) {
                // mm:ss
                return parts[0] * 60 + parts[1];
            } else if (parts.length === 3) {
                // hh:mm:ss
                return parts[0] * 3600 + parts[1] * 60 + parts[2];
            }

            return null;
        }

        /**
         * Display chapter markers on progress bar with YouTube-style segments
         */
        displayChaptersOnProgressBar(chapters) {

            // Check if chapters display is enabled
            if (!this.options.showYoutubeChapters) {
                if (this.api.player.options.debug) {
                    console.log('YT Plugin: YouTube chapters display disabled');
                }
                return;
            }

            if (!chapters || chapters.length === 0) return;

            const progressContainer = this.api.container.querySelector('.progress-container');
            if (!progressContainer) return;

            const duration = this.ytPlayer.getDuration();
            if (!duration || duration === 0) return;

            // Store chapters for tooltip display
            this.chapters = chapters;

            // Remove existing chapter markers and segments
            progressContainer.querySelectorAll('.chapter-marker, .chapter-segment').forEach(m => m.remove());

            // Create segments for each chapter (physically divided)
            chapters.forEach((chapter, index) => {
                const nextChapter = chapters[index + 1];
                const startPercent = (chapter.time / duration) * 100;
                const endPercent = nextChapter ? (nextChapter.time / duration) * 100 : 100;

                // Calculate segment width minus the gap
                const gapSize = nextChapter ? 6 : 0; // 6px gap between segments
                const widthPercent = endPercent - startPercent;

                // Create segment container
                const segment = document.createElement('div');
                segment.className = 'chapter-segment';
                segment.style.cssText = `
            position: absolute;
            left: ${startPercent}%;
            top: 0;
            width: calc(${widthPercent}% - ${gapSize}px);
            height: 100%;
            background: rgba(255, 255, 255, 0.3);
            cursor: pointer;
            z-index: 3;
            transition: background 0.2s;
            pointer-events: none;
        `;

                segment.dataset.chapterIndex = index;
                segment.dataset.time = chapter.time;
                segment.dataset.title = chapter.title;

                progressContainer.appendChild(segment);

                // Add marker at the START of next segment (not between)
                if (nextChapter) {
                    const marker = document.createElement('div');
                    marker.className = 'chapter-marker';
                    marker.style.cssText = `
                position: absolute !important;
                left: ${endPercent}% !important;
                top: 0 !important;
                width: 6px !important;
                height: 100% !important;
                background: transparent !important;
                border: none !important;
                box-shadow: none !important;
                margin-left: -3px !important;
                cursor: pointer !important;
                z-index: 10 !important;
            `;

                    marker.dataset.chapterTime = nextChapter.time;
                    marker.dataset.chapterTitle = nextChapter.title;

                    // Click on marker to jump to chapter start
                    marker.addEventListener('click', (e) => {
                        e.stopPropagation();
                        this.ytPlayer.seekTo(nextChapter.time, true);

                        if (this.api.player.options.debug) {
                            console.log(`YT Plugin: Jumped to chapter "${nextChapter.title}" at ${nextChapter.timeString}`);
                        }
                    });

                    progressContainer.appendChild(marker);
                }
            });

            if (this.api.player.options.debug) {
                console.log(`YT Plugin: ${chapters.length} chapter segments displayed with gaps`);
            }

            // Initialize chapter display in title overlay
            this.initChapterDisplayInOverlay();

            // Add chapter title tooltip
            this.addChapterTooltip();
        }

        /**
         * Add chapter title tooltip with edge detection
         */
        addChapterTooltip() {

            // Check if chapters display is enabled
            if (!this.options.showYoutubeChapters) {
                if (this.api.player.options.debug) {
                    console.log('YT Plugin: Chapter tooltip display disabled');
                }
                return;
            }

            if (!this.chapters || this.chapters.length === 0) return;

            const progressContainer = this.api.container.querySelector('.progress-container');
            if (!progressContainer) return;

            // Remove existing chapter tooltip
            let chapterTooltip = progressContainer.querySelector('.yt-chapter-tooltip');
            if (chapterTooltip) {
                chapterTooltip.remove();
            }

            // Create chapter tooltip
            chapterTooltip = document.createElement('div');
            chapterTooltip.className = 'yt-chapter-tooltip';
            chapterTooltip.style.cssText = `
        position: absolute;
        bottom: calc(100% + 35px);
        left: 0;
        background: rgba(28, 28, 28, 0.95);
        color: #fff;
        padding: 6px 12px;
        border-radius: 4px;
        font-size: 12px;
        font-weight: 600;
        white-space: nowrap;
        pointer-events: none;
        visibility: hidden;
        opacity: 0;
        z-index: 100001;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
        max-width: 250px;
        overflow: hidden;
        text-overflow: ellipsis;
        transform: translateX(-50%);
        transition: opacity 0.15s, visibility 0.15s;
    `;
            progressContainer.appendChild(chapterTooltip);

            // Get player container bounds for edge detection
            const getPlayerBounds = () => {
                return this.api.container.getBoundingClientRect();
            };

            // Show/hide chapter tooltip with edge detection
            progressContainer.addEventListener('mousemove', (e) => {
                if (!this.ytPlayer || !this.ytPlayer.getDuration) return;

                const rect = progressContainer.getBoundingClientRect();
                const playerRect = getPlayerBounds();
                const mouseX = e.clientX - rect.left;
                const percentage = Math.max(0, Math.min(1, mouseX / rect.width));
                const duration = this.ytPlayer.getDuration();
                const time = percentage * duration;

                // Find current chapter
                let currentChapter = null;
                for (let i = this.chapters.length - 1; i >= 0; i--) {
                    if (time >= this.chapters[i].time) {
                        currentChapter = this.chapters[i];
                        break;
                    }
                }

                if (currentChapter) {
                    chapterTooltip.textContent = currentChapter.title;
                    chapterTooltip.style.visibility = 'visible';
                    chapterTooltip.style.opacity = '1';

                    // Wait for tooltip to render to get its width
                    setTimeout(() => {
                        const tooltipWidth = chapterTooltip.offsetWidth;
                        const tooltipHalfWidth = tooltipWidth / 2;

                        // Calculate absolute position
                        const absoluteX = e.clientX;

                        // Check left edge
                        if (absoluteX - tooltipHalfWidth < playerRect.left) {
                            // Stick to left edge
                            const leftOffset = playerRect.left - rect.left;
                            chapterTooltip.style.left = `${leftOffset + tooltipHalfWidth}px`;
                            chapterTooltip.style.transform = 'translateX(-50%)';
                        }
                        // Check right edge
                        else if (absoluteX + tooltipHalfWidth > playerRect.right) {
                            // Stick to right edge
                            const rightOffset = playerRect.right - rect.left;
                            chapterTooltip.style.left = `${rightOffset - tooltipHalfWidth}px`;
                            chapterTooltip.style.transform = 'translateX(-50%)';
                        }
                        // Normal centering
                        else {
                            chapterTooltip.style.left = `${mouseX}px`;
                            chapterTooltip.style.transform = 'translateX(-50%)';
                        }
                    }, 0);
                } else {
                    chapterTooltip.style.visibility = 'hidden';
                    chapterTooltip.style.opacity = '0';
                }
            });

            progressContainer.addEventListener('mouseleave', () => {
                chapterTooltip.style.visibility = 'hidden';
                chapterTooltip.style.opacity = '0';
            });

            if (this.api.player.options.debug) {
                console.log('YT Plugin: Chapter tooltip added with edge detection');
            }
        }

        /**
         * Initialize chapter display in top bar subtitle (instead of title overlay)
         */
        initChapterDisplayInOverlay() {
            if (!this.chapters || this.chapters.length === 0) return;

            // Use topBar instead of old title-overlay
            const topBar = this.api.container.querySelector('.player-top-bar');
            if (!topBar) return;

            // Find or create subtitle element in top bar
            let subtitleElement = topBar.querySelector('.video-subtitle');

            if (!subtitleElement) {
                // Create subtitle element if it doesn't exist
                const titleSection = topBar.querySelector('.top-bar-title');
                if (!titleSection) return;

                subtitleElement = document.createElement('span');
                subtitleElement.className = 'video-subtitle chapter-name';
                titleSection.appendChild(subtitleElement);
            } else {
                // Add chapter-name class to existing subtitle
                subtitleElement.classList.add('chapter-name');
            }

            // Start monitoring playback to update chapter name
            this.startChapterNameMonitoring();

            if (this.api.player.options.debug) {
                console.log('YT Plugin: Chapter name display initialized in top bar');
            }
        }

        /**
         * Monitor playback and update chapter name dynamically
         */
        startChapterNameMonitoring() {
            if (this.chapterMonitorInterval) {
                clearInterval(this.chapterMonitorInterval);
            }

            // Update every 500ms to catch chapter changes
            this.chapterMonitorInterval = setInterval(() => {
                if (!this.ytPlayer || !this.chapters || this.chapters.length === 0) {
                    return;
                }

                try {
                    const currentTime = this.ytPlayer.getCurrentTime();
                    this.updateChapterNameDisplay(currentTime);
                } catch (error) {
                    if (this.api.player.options.debug) {
                        console.error('YT Plugin: Error updating chapter name', error);
                    }
                }
            }, 500);
        }

        /**
         * Update chapter name in top bar subtitle based on current time
         */
        updateChapterNameDisplay(currentTime) {
            // Use topBar instead of title-overlay
            const chapterElement = this.api.container.querySelector('.player-top-bar .video-subtitle.chapter-name');
            if (!chapterElement) return;

            // Find current chapter
            let currentChapter = null;
            for (let i = this.chapters.length - 1; i >= 0; i--) {
                if (currentTime >= this.chapters[i].time) {
                    currentChapter = this.chapters[i];
                    break;
                }
            }

            // Update or clear chapter name
            if (currentChapter) {
                chapterElement.textContent = currentChapter.title;
                chapterElement.style.display = 'block';
            } else {
                // Show original subtitle if no chapter active
                if (this.api.player.options.videoSubtitle) {
                    chapterElement.textContent = this.api.player.options.videoSubtitle;
                    chapterElement.style.display = 'block';
                } else {
                    chapterElement.style.display = 'none';
                }
            }
        }

        /**
         * Stop chapter name monitoring
         */
        stopChapterNameMonitoring() {
            if (this.chapterMonitorInterval) {
                clearInterval(this.chapterMonitorInterval);
                this.chapterMonitorInterval = null;
            }
        }

        /**
         * Enhance progress bar tooltip to show chapter title
         */
        enhanceProgressTooltipWithChapters() {
            if (!this.chapters || this.chapters.length === 0) return;

            const progressContainer = this.api.container.querySelector('.progress-container');
            if (!progressContainer) return;

            // Find existing tooltip
            let tooltip = progressContainer.querySelector('.yt-seek-tooltip');

            if (!tooltip) {
                // Create tooltip if it doesn't exist
                tooltip = document.createElement('div');
                tooltip.className = 'yt-seek-tooltip';
                tooltip.style.cssText = `
            position: absolute;
            bottom: calc(100% + 10px);
            left: 0;
            background: rgba(28, 28, 28, 0.95);
            color: #fff;
            padding: 8px 12px;
            border-radius: 4px;
            font-size: 13px;
            font-weight: 500;
            white-space: nowrap;
            pointer-events: none;
            visibility: hidden;
            z-index: 99999;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
            display: flex;
            flex-direction: column;
            gap: 4px;
            min-width: 80px;
        `;
                progressContainer.appendChild(tooltip);
            }

            // Add chapter title element to tooltip
            let chapterTitle = tooltip.querySelector('.chapter-title');
            if (!chapterTitle) {
                chapterTitle = document.createElement('div');
                chapterTitle.className = 'chapter-title';
                chapterTitle.style.cssText = `
            font-size: 12px;
            font-weight: 600;
            color: #fff;
            max-width: 200px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            border-bottom: 1px solid rgba(255, 255, 255, 0.2);
            padding-bottom: 4px;
            margin-bottom: 2px;
        `;
                tooltip.insertBefore(chapterTitle, tooltip.firstChild);
            }

            // Time display element
            let timeDisplay = tooltip.querySelector('.time-display');
            if (!timeDisplay) {
                timeDisplay = document.createElement('div');
                timeDisplay.className = 'time-display';
                timeDisplay.style.cssText = `
            font-size: 13px;
            font-weight: 500;
            color: rgba(255, 255, 255, 0.9);
        `;
                tooltip.appendChild(timeDisplay);
            }

            // Update tooltip on mousemove
            progressContainer.addEventListener('mousemove', (e) => {
                if (!this.ytPlayer || !this.ytPlayer.getDuration) return;

                const rect = progressContainer.getBoundingClientRect();
                const mouseX = e.clientX - rect.left;
                const percentage = Math.max(0, Math.min(1, mouseX / rect.width));
                const duration = this.ytPlayer.getDuration();
                const time = percentage * duration;

                // Find current chapter at this time
                let currentChapter = null;
                for (let i = this.chapters.length - 1; i >= 0; i--) {
                    if (time >= this.chapters[i].time) {
                        currentChapter = this.chapters[i];
                        break;
                    }
                }

                // Update chapter title
                if (currentChapter) {
                    chapterTitle.textContent = currentChapter.title;
                    chapterTitle.style.display = 'block';
                } else {
                    chapterTitle.style.display = 'none';
                }

                // Update time display
                timeDisplay.textContent = this.formatTime(time);

                // Position tooltip
                tooltip.style.left = `${mouseX}px`;
                tooltip.style.visibility = 'visible';
                tooltip.style.transform = 'translateX(-50%)';
            });

            progressContainer.addEventListener('mouseleave', () => {
                tooltip.style.visibility = 'hidden';
            });

            if (this.api.player.options.debug) {
                console.log('YT Plugin: Progress tooltip enhanced with chapter info');
            }
        }

        /**
         * Clear all cached chapters from localStorage
         */
        clearChaptersCache() {
            try {
                const keys = [];
                for (let i = 0; i < localStorage.length; i++) {
                    const key = localStorage.key(i);
                    if (key && (key.startsWith(this.cachePrefix) || key.startsWith(this.playlistCachePrefix))) {
                        keys.push(key);
                    }
                }

                keys.forEach(key => localStorage.removeItem(key));

                if (this.api.player.options.debug) {
                    console.log(`YT Plugin: Cleared ${keys.length} cached chapters`);
                }
            } catch (error) {
                if (this.api.player.options.debug) {
                    console.error('YT Plugin: Error clearing cache', error);
                }
            }
        }

        /**
         * Clear expired cache entries from localStorage
         */
        clearExpiredCache() {
            try {
                const now = Date.now();
                const keys = [];

                for (let i = 0; i < localStorage.length; i++) {
                    const key = localStorage.key(i);
                    if (key && key.startsWith(this.cachePrefix)) {
                        try {
                            const data = JSON.parse(localStorage.getItem(key));
                            if (now - data.timestamp >= this.cacheExpiration) {
                                keys.push(key);
                            }
                        } catch (e) {
                            // Invalid data, remove it
                            keys.push(key);
                        }
                    }
                }

                keys.forEach(key => localStorage.removeItem(key));

                if (this.api.player.options.debug) {
                    console.log(`YT Plugin: Cleared ${keys.length} expired cache entries`);
                }
            } catch (error) {
                if (this.api.player.options.debug) {
                    console.error('YT Plugin: Error clearing expired cache', error);
                }
            }
        }

        // ===== CLEANUP =====

        dispose() {
            if (this.api.player.options.debug) console.log('[YT Plugin] Disposing');

            this.resetEndDetectionState();
            this.unbindPlaylistButtons();
            this.removePlaylistUI();
            this.playlistVideos = [];
            this.playlistItems = [];
            this.currentPlaylistIndex = -1;
            this.playlistLoaded = false;
            this.playlistItemsLoaded = false;

            // Stop cursor sync interval
            if (this.cursorSyncInterval) {
                clearInterval(this.cursorSyncInterval);
                this.cursorSyncInterval = null;
            }

            // Remove cursor hide styles
            const cursorStyleEl = document.getElementById('youtube-cursor-hide-styles');
            if (cursorStyleEl) {
                cursorStyleEl.remove();
            }

            // Cleanup timeout
            if (this.playAttemptTimeout) {
                clearTimeout(this.playAttemptTimeout);
                this.playAttemptTimeout = null;
            }

            if (this.timeUpdateInterval) {
                clearInterval(this.timeUpdateInterval);
                this.timeUpdateInterval = null;
            }

            if (this.captionStateCheckInterval) {
                clearInterval(this.captionStateCheckInterval);
                this.captionStateCheckInterval = null;
            }

            if (this.qualityMonitorInterval) {
                clearInterval(this.qualityMonitorInterval);
                this.qualityMonitorInterval = null;
            }

            if (this.ytPlayer && this.ytPlayer.destroy) {
                this.ytPlayer.destroy();
                this.ytPlayer = null;
            }

            if (this.ytPlayerContainer) {
                this.ytPlayerContainer.remove();
                this.ytPlayerContainer = null;
            }
            this.ytPlayerMount = null;

            if (this.bufferMonitorInterval) {
                clearInterval(this.bufferMonitorInterval);
                this.bufferMonitorInterval = null;
            }

            this.removeMouseMoveOverlay();

            this.api.container.classList.remove('youtube-active');
            const styleEl = document.getElementById('youtube-controls-override');
            if (styleEl) styleEl.remove();

            // Stop chapter monitoring when plugin is destroyed
            this.stopChapterNameMonitoring();

            if (this.api.video) {
                this.api.video.style.display = '';
            }

            this.showPosterOverlay();

            if (this.liveCheckInterval) {
                clearInterval(this.liveCheckInterval);
                this.liveCheckInterval = null;
            }

            // Restore normal UI when destroying
            if (this.isLiveStream) {
                this.showTimeDisplay();
                this.restoreProgressBarNormal();

                const liveBadge = this.api.container.querySelector('.live-badge');
                if (liveBadge) {
                    liveBadge.remove();
                }
            }

            // Reset live stream tracking
            this.isLiveStream = false;
            this.isAtLiveEdge = false;

            if (this.liveProgressInterval) {
                clearInterval(this.liveProgressInterval);
                this.liveProgressInterval = null;
            }
        }
    }

    // Register plugin
    window.registerMYETVPlugin('youtube', YouTubePlugin);

})();
