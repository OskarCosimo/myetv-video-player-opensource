# MYETV Player - YouTube Plugin
Official YouTube integration plugin for MYETV Video Player. Play YouTube videos and playlists directly in your player with full control, playlist drawer navigation, and quality management.

---

## 📋 Table of Contents

- [Features](#features)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [Configuration Options](#configuration-options)
- [Usage Methods](#usage-methods)
- [Playlist Support](#playlist-support)
- [API Methods](#api-methods)
- [Events](#events)
- [Quality Control](#quality-control)
- [Examples](#examples)
- [FAQ](#faq)
- [Troubleshooting](#troubleshooting)

---

## Features

- **Full YouTube Integration**: Play any YouTube video or playlist using ID or URL
- **Native YouTube Playlist Support**: Supports playlist-only URLs (`/playlist?list=...`, `/playlist/...`) and video + playlist URLs (`watch?v=...&list=...`)
- **Playlist Drawer & Bottom Bar**:
  - When `showYouTubeUI: true`, adds a dedicated non-overlapping bottom bar and resizes the YouTube iframe above it (`calc(100% - playlistBarHeight)`)
  - When `showYouTubeUI: false`, integrates Prev/Next controls and a playlist toggle button inside MYETV Player's custom control bar
- **Auto-Detection**: Automatically detects YouTube video and playlist IDs from multiple sources
- **Quality Control**: Manage video quality (144p to 4K) with custom quality menu
- **Smart Loading**: Asynchronous YouTube IFrame API loading
- **Seamless Sync**: Synchronizes player controls with YouTube player
- **Flexible UI**: Show/hide YouTube native controls
- **Event System**: Rich event callbacks for all YouTube player states and playlist changes
- **Easy Integration**: Works with existing MYETV Player installations
- **Responsive**: Works on desktop and mobile devices

---

## Installation

### Method 1: Direct Script Include

```html
<!-- Load MYETV Player Core -->
<script src="dist/myetv-player.js"></script>

<!-- Load YouTube Plugin -->
<script src="plugins/myetv-player-youtube-plugin.js"></script>
```

### Method 2: Module Import

```javascript
import MYETVPlayer from './myetv-player.js';
import './plugins/myetv-player-youtube-plugin.js';
```

---

## Quick Start

### Basic Usage

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>MYETV Player - YouTube Plugin</title>
    <link rel="stylesheet" href="dist/myetv-player.css">
</head>
<body>
    <!-- Video Element -->
    <video id="myVideo" class="video-player"></video>

    <script src="dist/myetv-player.js"></script>
    <script src="plugins/myetv-player-youtube-plugin.js"></script>

    <script>
        // Initialize player with YouTube plugin
        const player = new MYETVPlayer('myVideo', {
            debug: true,
            plugins: {
                youtube: {
                    videoId: 'dQw4w9WgXcQ', // YouTube video ID
                    autoplay: false,
                    quality: 'hd720'
                }
            }
        });
    </script>
</body>
</html>
```

---

## Configuration Options

```javascript
const player = new MYETVPlayer('myVideo', {
    plugins: {
        youtube: {
            // YouTube video ID (optional when playlistId is provided or using auto-detection)
            videoId: 'dQw4w9WgXcQ',

            // YouTube playlist ID (can be used alone or together with videoId)
            playlistId: null,

            // YouTube Data API v3 key (optional; used for chapters, channel watermark, and playlist titles/thumbnails)
            apiKey: null,

            // Auto-play video on load
            autoplay: false,

            // Show YouTube native controls (true) or use player controls (false)
            showYouTubeUI: false,

            // Show the button on the controlbar to enable the YouTube native controls temporarily
            showNativeControlsButton: true,

            // Remember the user preference when clicking the native controls button
            rememberNativeControlsPreference: true,

            // Extract and show YouTube chapters (API Key is required)
            showYoutubeChapters: true,

            // Show dedicated bottom playlist bar when showYouTubeUI is true (or native controls are active)
            showPlaylistBar: true,

            // Height in pixels of the bottom playlist bar
            playlistBarHeight: 36,

            // Use the youtube-nocookie.com domain instead of the main youtube.com domain
            noCookie: false,

            // Controlbar opacity or semi-transparency (values from 0 to 1)
            controlBarOpacity: 0.95,

            // Overlay title opacity or semi-transparency (values from 0 to 1)
            titleOverlayOpacity: 0.95,

            // Enable or disable mouse clicks directly over the YouTube player even if showYouTubeUI is false
            mouseClick: false,

            // Auto-detect video ID and playlist ID from data attributes and sources
            autoLoadFromData: true,

            // Initial quality ('auto', 'tiny', 'small', 'medium', 'large', 'hd720', 'hd1080', 'hd1440', 'hd2160', 'highres')
            quality: 'auto',

            // Enable quality control in player UI
            enableQualityControl: true,

            // Enable captions/subtitles control
            enableCaptions: true,

            // Enable channel information retrieval for watermark (API Key is required)
            enableChannelWatermark: false,

            // Set the default language for auto subtitles
            autoCaptionLanguage: 'en'
        }
    }
});
```

### Quality Options

| Quality Value | Resolution | Description |
|---------------|------------|-------------|
| `'highres'` | 2160p (4K) | Ultra HD (if available) |
| `'hd1080'` | 1080p | Full HD |
| `'hd720'` | 720p | HD |
| `'large'` | 480p | Standard |
| `'medium'` | 360p | Low |
| `'small'` | 240p | Very Low |
| `'tiny'` | 144p | Minimal |
| `'default'` or `'auto'` | Auto | YouTube auto-selects |

---

## Usage Methods

### Method 1: Using Data Attributes (Recommended)

```html
<!-- Single video -->
<video id="myVideo" class="video-player"
       data-video-id="dQw4w9WgXcQ"
       data-video-type="youtube">
</video>

<!-- Playlist (with optional starting videoId) -->
<video id="myPlaylist" class="video-player"
       data-video-id="3Rgrd-dCCEs"
       data-playlist-id="PLbfQKeDVlC1c"
       data-video-type="youtube">
</video>

<script>
    const player = new MYETVPlayer('myVideo', {
        plugins: {
            youtube: {
                autoLoadFromData: true // Enable auto-detection (default)
            }
        }
    });
</script>
```

### Method 2: Using Source Element

```html
<video id="myVideo" class="video-player">
    <source src="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
            type="video/youtube">
</video>

<!-- Or a playlist URL -->
<video id="myPlaylist" class="video-player">
    <source src="https://www.youtube.com/playlist?list=PLbfQKeDVlC1c"
            type="video/youtube">
</video>

<script>
    const player = new MYETVPlayer('myVideo', {
        plugins: { youtube: {} }
    });
</script>
```

### Method 3: Load Video or Playlist Dynamically

```html
<video id="myVideo" class="video-player"></video>

<script>
    const player = new MYETVPlayer('myVideo', {
        plugins: { youtube: {} }
    });

    // Load a single YouTube video after initialization
    player.loadYouTubeVideo('dQw4w9WgXcQ');

    // Load a video with playerVars options
    player.loadYouTubeVideo('dQw4w9WgXcQ', {
        playerVars: {
            autoplay: 1,
            start: 30 // Start at 30 seconds
        }
    });

    // Load a YouTube playlist
    player.loadYouTubePlaylist('PLbfQKeDVlC1c');

    // Load a YouTube playlist starting from a specific video
    player.loadYouTubePlaylist('PLbfQKeDVlC1c', {
        videoId: '3Rgrd-dCCEs'
    });
</script>
```

### Method 4: Video ID / Playlist ID in Initialization Options

```html
<video id="myVideo" class="video-player"></video>

<script>
    const player = new MYETVPlayer('myVideo', {
        plugins: {
            youtube: {
                playlistId: 'PLbfQKeDVlC1c',
                videoId: '3Rgrd-dCCEs', // Optional: start playback from this item
                apiKey: 'YOUR_YOUTUBE_DATA_API_KEY', // Optional: enables titles/thumbnails in playlist drawer
                showYouTubeUI: true,
                showPlaylistBar: true,
                playlistBarHeight: 36,
                autoplay: true
            }
        }
    });
</script>
```

**Supported URL Formats:**
- `https://www.youtube.com/watch?v=VIDEO_ID`
- `https://www.youtube.com/watch?v=VIDEO_ID&list=PLAYLIST_ID`
- `https://www.youtube.com/playlist?list=PLAYLIST_ID`
- `https://www.youtube.com/playlist/PLAYLIST_ID`
- `https://youtu.be/VIDEO_ID` (with optional `?list=PLAYLIST_ID`)
- `https://youtu.be/live/VIDEO_ID`
- `https://www.youtube.com/embed/VIDEO_ID`
- `https://www.youtube.com/shorts/VIDEO_ID`
- `https://www.youtube.com/live/VIDEO_ID`
- `https://www.youtube.com/v/VIDEO_ID`
- `VIDEO_ID` (11-character ID directly)

---

## Playlist Support

Because the native YouTube IFrame embed only displays Previous/Next buttons without a tracklist drawer, the plugin adds a built-in playlist UI that adapts automatically to the active control mode:

- **With `showYouTubeUI: true` (or when native YouTube controls are toggled on):**
  - If `showPlaylistBar: true`, a fixed bottom bar (`playlistBarHeight`, default `36px`) is rendered underneath the player.
  - The YouTube iframe container is resized to `calc(100% - playlistBarHeight)` so the bar never overlaps the video or YouTube's native controls.
  - The bar provides **Previous**, **Next**, current item title, position counter (`1 / 12 ▲`), and toggles the playlist drawer.
  - When temporarily returning from custom UI to native UI via the native controls button, the return button is automatically lifted above the playlist bar.
- **With `showYouTubeUI: false`:**
  - The custom player's `.playlist-prev-btn` and `.playlist-next-btn` buttons are enabled and wired to YouTube's playlist navigation.
  - A playlist toggle button with the current index badge (`1/12`) is added to `.controls-right` to open the same playlist drawer.
- **Playlist Drawer Data & Caching:**
  - When `apiKey` is provided, the plugin fetches full item metadata (`title`, `channelTitle`, `thumbnail`, `position`) from YouTube Data API v3 (`playlistItems`, up to 3 pages / 150 items) and caches results in `localStorage` for 6 hours (`myetv_yt_playlist_*`).
  - Without an `apiKey` (or for playlists unavailable via Data API such as private playlists or some Mix/Radio playlists), it falls back to `ytPlayer.getPlaylist()` IDs and YouTube thumbnail URLs so items remain clickable.
- **End & Error Behavior:**
  - Intermediate video endings are ignored so YouTube advances automatically to the next item; the player's `ended` event is fired only when the last item finishes.
  - YouTube Shorts auto-loop end detection is skipped for intermediate playlist items.
  - If a playlist item fails to play (unavailable/private/deleted) and it is not the last item, the plugin automatically skips to the next video.

---

## API Methods

The YouTube plugin adds the following methods to your player instance:

### `player.loadYouTubeVideo(videoId, options)`

Load a YouTube video by ID (optionally inside a playlist).

```javascript
// Basic usage
player.loadYouTubeVideo('dQw4w9WgXcQ');

// With options
player.loadYouTubeVideo('dQw4w9WgXcQ', {
    playlistId: 'PLbfQKeDVlC1c', // Optional
    playerVars: {
        autoplay: 1,
        start: 60,      // Start at 1 minute
        end: 180,       // End at 3 minutes
        cc_load_policy: 1  // Show captions by default
    }
});
```

**Parameters:**
- `videoId` (String|null): YouTube video ID (can be `null` if `options.playlistId` is set)
- `options` (Object): Optional configuration
  - `playlistId` (String): Optional YouTube playlist ID
  - `playerVars` (Object): YouTube player parameters

**Returns:** void

---

### `player.loadYouTubePlaylist(playlistId, options)`

Load a YouTube playlist by ID.

```javascript
// Load playlist from first item
player.loadYouTubePlaylist('PLbfQKeDVlC1c');

// Load playlist starting at a specific video
player.loadYouTubePlaylist('PLbfQKeDVlC1c', {
    videoId: '3Rgrd-dCCEs',
    playerVars: {
        autoplay: 1
    }
});
```

**Parameters:**
- `playlistId` (String): YouTube playlist ID
- `options` (Object): Optional configuration (`videoId`, `playerVars`)

**Returns:** void

---

### `player.getYouTubeVideoId()`

Get the currently loaded YouTube video ID.

```javascript
const videoId = player.getYouTubeVideoId();
console.log('Current video ID:', videoId);
```

**Returns:** String - YouTube video ID or null

---

### `player.getYouTubePlaylistId()`

Get the currently loaded YouTube playlist ID.

```javascript
const playlistId = player.getYouTubePlaylistId();
console.log('Current playlist ID:', playlistId);
```

**Returns:** String - YouTube playlist ID or null

---

### `player.isYouTubeActive()`

Check if YouTube player is currently active.

```javascript
if (player.isYouTubeActive()) {
    console.log('YouTube player is active');
} else {
    console.log('Regular video player is active');
}
```

**Returns:** Boolean

---

### `player.isYouTubePlaylistActive()`

Check if the plugin is currently playing a YouTube playlist.

```javascript
if (player.isYouTubePlaylistActive()) {
    console.log('YouTube playlist mode is active');
}
```

**Returns:** Boolean

---

### `player.getYouTubePlaylist()`

Get the array of video IDs in the active YouTube playlist.

```javascript
const videoIds = player.getYouTubePlaylist();
console.log('Playlist items:', videoIds);
```

**Returns:** Array of video ID strings

---

### `player.getYouTubePlaylistIndex()`

Get the zero-based index of the currently playing video in the YouTube playlist.

```javascript
const index = player.getYouTubePlaylistIndex();
console.log('Current playlist index:', index);
```

**Returns:** Number (`-1` if not available)

---

### `player.nextYouTubeVideo()` / `player.prevYouTubeVideo()`

Navigate to the next or previous video in the active YouTube playlist. (The core `player.nextVideo()` and `player.prevVideo()` methods are also automatically routed here while a YouTube playlist is active.)

```javascript
player.nextYouTubeVideo();
player.prevYouTubeVideo();
```

**Returns:** Boolean - Success status

---

### `player.getYouTubeQualities()`

Get available quality levels for current YouTube video.

```javascript
const qualities = player.getYouTubeQualities();
console.log('Available qualities:', qualities);
```

**Returns:** Array of quality objects

---

### `player.setYouTubeQuality(quality)`

Set YouTube video quality.

```javascript
player.setYouTubeQuality('hd720');
player.setYouTubeQuality('hd1080');
player.setYouTubeQuality('auto');
```

**Parameters:**
- `quality` (String): Quality level identifier

**Returns:** void

---

### `player.getYouTubeCurrentQuality()`

Get current playback quality.

```javascript
const currentQuality = player.getYouTubeCurrentQuality();
console.log('Current quality:', currentQuality);
```

**Returns:** String - Quality identifier

---

### `player.getYouTubeCaptions()` / `player.setYouTubeCaptions(trackIndex)` / `player.toggleYouTubeCaptions()`

Manage YouTube captions/subtitles tracks.

```javascript
const captions = player.getYouTubeCaptions();
player.setYouTubeCaptions(0);
player.toggleYouTubeCaptions();
```

---

## Events

The YouTube plugin triggers the following custom events:

### `youtubeplugin:ready`

Fired when YouTube IFrame API is loaded and ready.

```javascript
player.addEventListener('youtubeplugin:ready', (data) => {
    console.log('YouTube API is ready');
});
```

---

### `youtubeplugin:videoloaded`

Fired when a YouTube video or playlist is loaded.

```javascript
player.addEventListener('youtubeplugin:videoloaded', (data) => {
    console.log('YouTube media loaded:', data.videoId, data.playlistId);
});
```

**Event Data:**
- `videoId` (String|null): Loaded video ID
- `playlistId` (String|null): Loaded playlist ID

---

### `youtubeplugin:playerready`

Fired when YouTube player is ready and initialized.

```javascript
player.addEventListener('youtubeplugin:playerready', (data) => {
    console.log('YouTube player ready');
});
```

---

### `playlistchange`

Fired when the active video inside a YouTube playlist changes.

```javascript
player.addEventListener('playlistchange', (data) => {
    console.log(`Playlist ${data.playlistId}: ${data.fromVideoId} -> ${data.toVideoId} (${data.toIndex + 1}/${data.totalVideos})`);
});
```

**Event Data:**
- `playlistId` (String): Active playlist ID
- `fromVideoId` (String|null): Previous video ID
- `toVideoId` (String): New video ID
- `toIndex` (Number): New zero-based playlist index
- `totalVideos` (Number): Number of items in the playlist

---

### `youtubeplugin:qualitiesloaded`

Fired when available quality levels are loaded.

```javascript
player.addEventListener('youtubeplugin:qualitiesloaded', (data) => {
    console.log('Available qualities:', data.qualities);
});
```

**Event Data:**
- `qualities` (Array): Array of quality objects

---

### `youtubeplugin:qualitychanged`

Fired when video quality changes.

```javascript
player.addEventListener('youtubeplugin:qualitychanged', (data) => {
    console.log('Quality changed to:', data.quality, data.label);
});
```

**Event Data:**
- `quality` (String): New quality value
- `label` (String): Human-readable quality label

---

### `youtubeplugin:error`

Fired when YouTube player encounters an error.

```javascript
player.addEventListener('youtubeplugin:error', (data) => {
    console.error('Error code:', data.errorCode, 'video:', data.videoId, 'playlist:', data.playlistId);
});
```

**Event Data:**
- `errorCode` (Number): YouTube error code
- `videoId` (String|null): Active video ID
- `playlistId` (String|null): Active playlist ID

**Error Codes:**
- `2`: Invalid video ID
- `5`: HTML5 player error
- `100`: Video not found or private
- `101`: Video not allowed to be embedded
- `150`: Video not allowed to be embedded

---

### Standard Player Events

The plugin also triggers standard player events:

```javascript
// Play event
player.addEventListener('played', (data) => {
    console.log('YouTube video playing');
});

// Pause event
player.addEventListener('paused', (data) => {
    console.log('YouTube video paused');
});

// End event (for playlists, fired only when the last video ends)
player.addEventListener('ended', (data) => {
    console.log('YouTube video/playlist ended');
});
```

---

## Quality Control

### Automatic Quality Menu Integration

The plugin automatically integrates with MYETV Player's quality selector if available:

```javascript
const player = new MYETVPlayer('myVideo', {
    plugins: {
        youtube: {
            videoId: 'dQw4w9WgXcQ',
            enableQualityControl: true // Enable quality menu integration
        }
    }
});
```

The quality menu will be automatically populated with available YouTube qualities.

---

### Custom Quality Selector

Create a custom quality selector:

```html
<div id="custom-quality-selector"></div>

<script>
    const player = new MYETVPlayer('myVideo', {
        plugins: { youtube: { videoId: 'dQw4w9WgXcQ' } }
    });

    // Wait for qualities to load
    player.addEventListener('youtubeplugin:qualitiesloaded', (data) => {
        const selector = document.getElementById('custom-quality-selector');

        data.qualities.forEach(quality => {
            const button = document.createElement('button');
            button.textContent = quality.label;
            button.onclick = () => {
                player.setYouTubeQuality(quality.value);
            };
            selector.appendChild(button);
        });
    });

    // Highlight current quality
    player.addEventListener('youtubeplugin:qualitychanged', (data) => {
        console.log('Now playing at:', data.label);
    });
</script>
```

---

## Examples

### Example 1: Switching Between Videos and Playlists

```html
<video id="myVideo" class="video-player"></video>

<div id="playlist">
    <button onclick="loadVideo('dQw4w9WgXcQ')">Video 1</button>
    <button onclick="loadVideo('9bZkp7q19f0')">Video 2</button>
    <button onclick="loadPlaylist('PLbfQKeDVlC1c')">YouTube Playlist</button>
</div>

<script>
    const player = new MYETVPlayer('myVideo', {
        plugins: {
            youtube: {
                showYouTubeUI: true,
                showPlaylistBar: true
            }
        }
    });

    function loadVideo(videoId) {
        player.loadYouTubeVideo(videoId);
    }

    function loadPlaylist(playlistId) {
        player.loadYouTubePlaylist(playlistId);
    }
</script>
```

---

### Example 2: Quality Presets

```javascript
const player = new MYETVPlayer('myVideo', {
    plugins: { youtube: { videoId: 'dQw4w9WgXcQ' } }
});

// Create quality preset buttons
const qualityPresets = {
    'High': 'hd1080',
    'Medium': 'hd720',
    'Low': 'large',
    'Auto': 'auto'
};

Object.entries(qualityPresets).forEach(([label, quality]) => {
    const btn = document.createElement('button');
    btn.textContent = label;
    btn.onclick = () => player.setYouTubeQuality(quality);
    document.body.appendChild(btn);
});
```

---

### Example 3: Video Information Display

```javascript
const player = new MYETVPlayer('myVideo', {
    plugins: { youtube: { videoId: 'dQw4w9WgXcQ' } }
});

// Display video info
player.addEventListener('youtubeplugin:videoloaded', (data) => {
    document.getElementById('video-id').textContent = data.videoId || data.playlistId;
});

player.addEventListener('youtubeplugin:qualitiesloaded', (data) => {
    const maxQuality = data.qualities[0]?.label || 'Unknown';
    document.getElementById('max-quality').textContent = maxQuality;
});

player.addEventListener('youtubeplugin:qualitychanged', (data) => {
    document.getElementById('current-quality').textContent = data.label;
});
```

---

### Example 4: Error Handling

```javascript
const player = new MYETVPlayer('myVideo', {
    plugins: { youtube: {} }
});

// Handle errors gracefully
player.addEventListener('youtubeplugin:error', (data) => {
    const errorDiv = document.createElement('div');
    errorDiv.className = 'error-message';
    errorDiv.textContent = `Error code: ${data.errorCode}`;

    document.getElementById('player-container').appendChild(errorDiv);

    // Try fallback video (for single video mode)
    if (!player.isYouTubePlaylistActive() && (data.errorCode === 100 || data.errorCode === 101)) {
        setTimeout(() => {
            player.loadYouTubeVideo('FALLBACK_VIDEO_ID');
        }, 3000);
    }
});
```

---

### Example 5: Advanced Configuration

```javascript
const player = new MYETVPlayer('myVideo', {
    debug: true,
    plugins: {
        youtube: {
            videoId: '3Rgrd-dCCEs',
            playlistId: 'PLbfQKeDVlC1c',
            apiKey: 'YOUR_YOUTUBE_DATA_API_KEY',
            autoplay: true,
            quality: 'hd720',
            showYouTubeUI: false,
            showPlaylistBar: true,
            playlistBarHeight: 36,
            enableQualityControl: true
        }
    }
});

// Track video state
let watchTime = 0;
setInterval(() => {
    if (player.isYouTubeActive()) {
        watchTime++;
        console.log('Watch time:', watchTime, 'seconds');
    }
}, 1000);

// Log quality changes
player.addEventListener('youtubeplugin:qualitychanged', (data) => {
    console.log(`Quality changed to ${data.quality}`);
});
```

---

### Example 6: Mobile-Optimized Setup

```javascript
// Detect mobile device
const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

const player = new MYETVPlayer('myVideo', {
    plugins: {
        youtube: {
            videoId: 'dQw4w9WgXcQ',
            autoplay: false, // Don't autoplay on mobile
            quality: isMobile ? 'large' : 'hd1080', // Lower quality for mobile
            showYouTubeUI: isMobile, // Use YouTube UI on mobile
            showPlaylistBar: true
        }
    }
});
```

---

## FAQ

### Q: Does this plugin work without an API key?

**A:** Yes! Playback and playlist navigation work without an API key. Providing `apiKey` (YouTube Data API v3) enables richer metadata features: video chapters, channel watermark, and full video titles/channel names/thumbnails inside the playlist drawer. Without an API key, the playlist drawer falls back to IDs from `ytPlayer.getPlaylist()` with thumbnail images.

---

### Q: How do YouTube playlists behave with `showYouTubeUI: true` vs `false`?

**A:**
- With `showYouTubeUI: true` (and `showPlaylistBar: true`), a compact bottom bar (`36px` by default) is placed below the resized YouTube iframe with Previous, Next, active title, counter, and playlist drawer toggle.
- With `showYouTubeUI: false`, the custom player control bar displays Previous, Next, and the playlist drawer button right next to the other controls.
- Switching between custom and native controls automatically updates the layout.

---

### Q: Can I play age-restricted videos?

**A:** Age-restricted videos may not work in embedded players due to YouTube's policies. You'll receive error code 101 or 150 in such cases.

---

### Q: How do I extract video or playlist IDs from a YouTube URL?

**A:** The plugin automatically extracts both video and playlist IDs from standard YouTube URLs:
- `https://www.youtube.com/watch?v=dQw4w9WgXcQ`
- `https://www.youtube.com/watch?v=3Rgrd-dCCEs&list=PLbfQKeDVlC1c`
- `https://www.youtube.com/playlist?list=PLbfQKeDVlC1c`
- `https://www.youtube.com/playlist/PLbfQKeDVlC1c`
- `https://youtu.be/dQw4w9WgXcQ`
- `https://www.youtube.com/embed/dQw4w9WgXcQ`
- `https://www.youtube.com/shorts/dQw4w9WgXcQ`
- `https://www.youtube.com/live/dQw4w9WgXcQ`

You can also pass raw IDs directly via `videoId` and/or `playlistId`.

---

### Q: Can I use both YouTube and regular videos?

**A:** Yes! The plugin coexists with regular video playback. Load YouTube videos using plugin methods, and regular videos using standard video sources.

```javascript
// Load YouTube video
player.loadYouTubeVideo('dQw4w9WgXcQ');

// Later, load regular video
player.video.src = 'local-video.mp4';
player.play();
```

---

### Q: Does quality switching work immediately?

**A:** Quality switching depends on YouTube's API. The new quality might not apply immediately, especially if the requested quality isn't available or if the video is buffering. In playlist mode, switching quality keeps the active playlist queue intact.

---

### Q: Can I customize the YouTube player appearance?

**A:** You can use the `showYouTubeUI` option:
- `false` (default): Use MYETV Player controls
- `true`: Show YouTube native controls (plus the optional bottom playlist bar via `showPlaylistBar` / `playlistBarHeight`)

For advanced customization, YouTube's embedded player has limited styling options due to YouTube's policies.

---

### Q: How do I handle videos that can't be embedded?

**A:** Listen to the error event:

```javascript
player.addEventListener('youtubeplugin:error', (data) => {
    if (data.errorCode === 101 || data.errorCode === 150) {
        // Video cannot be embedded
        window.open(`https://youtube.com/watch?v=${player.getYouTubeVideoId()}`, '_blank');
    }
});
```

In playlist mode, unavailable intermediate items are automatically skipped so playback continues to the next video.

---

## Troubleshooting

### Issue: YouTube API not loading

**Solution:**
- Check browser console for errors
- Ensure internet connection is active
- Verify no ad blockers are blocking YouTube scripts
- Check for CSP (Content Security Policy) restrictions

```javascript
// Listen for API ready event
player.addEventListener('youtubeplugin:ready', () => {
    console.log('YouTube API loaded successfully');
});
```

---

### Issue: Video not playing

**Possible causes:**
1. Invalid video or playlist ID
2. Video/playlist is private or deleted
3. Video is age-restricted
4. Video cannot be embedded

**Solution:**
```javascript
player.addEventListener('youtubeplugin:error', (data) => {
    console.error('Error code:', data.errorCode, 'video:', data.videoId, 'playlist:', data.playlistId);
});
```

---

### Issue: Playlist drawer shows `Video 1`, `Video 2` instead of titles

**Possible causes:**
- `apiKey` is not configured
- YouTube Data API v3 quota is exhausted or restricted
- The playlist is private or an auto-generated Mix (`RD...`) not exposed by `playlistItems`

**Solution:**
- Configure a valid YouTube Data API v3 key in `apiKey` with access to `playlistItems`.
- If the playlist was previously cached without titles, clear `myetv_yt_playlist_*` entries from `localStorage`.

---

### Issue: Quality not changing

**Solution:**
- Ensure `enableQualityControl` is true
- Check if requested quality is available using `getYouTubeQualities()`
- Quality changes may take a few seconds to apply

```javascript
// Check available qualities first
player.addEventListener('youtubeplugin:qualitiesloaded', (data) => {
    console.log('Available:', data.qualities);

    // Set quality only if available
    if (data.qualities.some(q => q.value === 'hd1080')) {
        player.setYouTubeQuality('hd1080');
    }
});
```

---

### Issue: Controls not synchronizing

**Solution:**
- Ensure plugin is loaded after core player
- Check for JavaScript errors in console
- Verify `showYouTubeUI` is set correctly

---

### Debug Mode

Enable debug mode to see detailed logs:

```javascript
const player = new MYETVPlayer('myVideo', {
    debug: true,
    plugins: { youtube: { videoId: 'dQw4w9WgXcQ' } }
});
```

Debug messages will appear in the browser console with the `[YT Plugin]` prefix.

---

## Resources

- **MYETV Player**: [https://www.myetv.tv](https://www.myetv.tv)
- **YouTube IFrame API**: [YouTube IFrame Player API Documentation](https://developers.google.com/youtube/iframe_api_reference)
- **YouTube Data API v3**: [PlaylistItems Documentation](https://developers.google.com/youtube/v3/docs/playlistItems/list)
- **GitHub**: [MYETV Video Player Open Source](https://github.com/OskarCosimo/myetv-video-player-opensource/)
- **Author**: [https://oskarcosimo.com](https://oskarcosimo.com)

---

## License

MIT License - See main project for details.

---

## Contributing

Contributions are welcome! Please submit pull requests or open issues on GitHub.

---

**Enjoy seamless YouTube integration!**
