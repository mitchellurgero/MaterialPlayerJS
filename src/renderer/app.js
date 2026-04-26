const audio = document.getElementById('audio-engine');
const btnPlayPause = document.getElementById('btn-play-pause');
const playIcon = document.getElementById('play-icon');
const btnPrev = document.getElementById('btn-prev');
const btnNext = document.getElementById('btn-next');
const btnShuffle = document.getElementById('btn-shuffle');
const btnRepeat = document.getElementById('btn-repeat');
const btnMute = document.getElementById('btn-mute');
const volumeIcon = document.getElementById('volume-icon');
const progressBar = document.getElementById('progress-bar');
const volumeBar = document.getElementById('volume-bar');
const timeCurrent = document.getElementById('time-current');
const timeTotal = document.getElementById('time-total');
const npTitle = document.getElementById('np-title');
const npArtistAlbum = document.getElementById('np-artist-album');
const npArtwork = document.getElementById('np-artwork');
const npArtworkPlaceholder = document.getElementById('np-artwork-placeholder');
const libraryTbody = document.getElementById('library-tbody');
const libraryTable = document.getElementById('library-table');
const libraryEmpty = document.getElementById('library-empty');
const searchInput = document.getElementById('search-input');
const btnRefresh = document.getElementById('btn-refresh');
const btnShufflePlay = document.getElementById('btn-shuffle-play');
const btnChooseFolder = document.getElementById('btn-choose-folder');
const btnSaveSettings = document.getElementById('btn-save-settings');
const folderDisplay = document.getElementById('folder-display');
const themeToggle = document.getElementById('theme-toggle');

let tracks = [];
let filteredTracks = [];
let currentIndex = -1;
let shuffle = false;
let repeat = 'none';
let shuffleOrder = [];
let settings = { musicFolder: '', theme: 'dark' };
let isSeeking = false;
let prevVolume = 0.8;
let sortKey = 'title';
let sortDir = 'asc';

function formatTime(seconds) {
  if (!isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function applyTheme(theme) {
  document.body.classList.remove('theme-dark', 'theme-light');
  document.body.classList.add(`theme-${theme}`);
  document.querySelectorAll('#theme-toggle .seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.theme === theme);
  });
}

async function loadSettings() {
  settings = await window.api.getSettings();
  applyTheme(settings.theme);
  folderDisplay.textContent = settings.musicFolder || 'Not configured';
  if (settings.musicFolder) {
    await loadLibrary(settings.musicFolder, false);
  }
}

async function loadLibrary(folder, forceRescan = false) {
  libraryTable.classList.add('hidden');
  libraryEmpty.classList.remove('hidden');
  libraryEmpty.innerHTML = '<span class="material-symbols-rounded large-icon">hourglass_top</span><p class="body-large">Loading library...</p>';

  if (!forceRescan) {
    const cached = await window.api.getCachedLibrary();
    if (cached && cached.folder === folder && Array.isArray(cached.tracks) && cached.tracks.length > 0) {
      tracks = cached.tracks;
      if (tracks.length === 0) {
        libraryEmpty.innerHTML = '<span class="material-symbols-rounded large-icon">library_music</span><p class="body-large">No supported audio files found.</p>';
        return;
      }
      filterTracks(searchInput.value);
      libraryTable.classList.remove('hidden');
      libraryEmpty.classList.add('hidden');
      return;
    }
  }

  libraryEmpty.innerHTML = '<span class="material-symbols-rounded large-icon">hourglass_top</span><p class="body-large">Scanning library...</p>';
  tracks = await window.api.scanLibrary(folder);
  await window.api.saveLibraryCache({ folder, tracks });

  if (tracks.length === 0) {
    libraryEmpty.innerHTML = '<span class="material-symbols-rounded large-icon">library_music</span><p class="body-large">No supported audio files found.</p>';
    return;
  }

  filterTracks(searchInput.value);
  libraryTable.classList.remove('hidden');
  libraryEmpty.classList.add('hidden');
}

function filterTracks(query) {
  const q = query.trim().toLowerCase();
  filteredTracks = q
    ? tracks.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.album.toLowerCase().includes(q)
      )
    : tracks.slice();
  sortTracks();
}

function sortTracks() {
  if (sortKey) {
    filteredTracks.sort((a, b) => {
      let av = a[sortKey] ?? '';
      let bv = b[sortKey] ?? '';
      if (sortKey === 'duration') {
        av = Number(av);
        bv = Number(bv);
        return sortDir === 'asc' ? av - bv : bv - av;
      }
      const cmp = String(av).localeCompare(String(bv));
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }
  renderLibrary();
}

function renderLibrary() {
  libraryTbody.innerHTML = '';
  filteredTracks.forEach((track, idx) => {
    const tr = document.createElement('tr');
    tr.dataset.index = idx;
    if (currentIndex !== -1 && tracks[currentIndex] && track.id === tracks[currentIndex].id) {
      tr.classList.add('playing');
    }

    const tdNum = document.createElement('td');
    tdNum.className = 'col-num-cell';
    tdNum.textContent = idx + 1;

    const tdArt = document.createElement('td');
    tdArt.className = 'col-art';
    if (track.artwork) {
      const img = document.createElement('img');
      img.className = 'track-art';
      img.src = track.artwork;
      img.alt = '';
      tdArt.appendChild(img);
    } else {
      const ph = document.createElement('div');
      ph.className = 'track-art-placeholder';
      ph.innerHTML = '<span class="material-symbols-rounded">music_note</span>';
      tdArt.appendChild(ph);
    }

    const tdTitle = document.createElement('td');
    tdTitle.textContent = track.title;

    const tdArtist = document.createElement('td');
    tdArtist.textContent = track.artist;

    const tdAlbum = document.createElement('td');
    tdAlbum.textContent = track.album;

    const tdDuration = document.createElement('td');
    tdDuration.className = 'col-duration';
    tdDuration.textContent = formatTime(track.duration);

    tr.append(tdNum, tdArt, tdTitle, tdArtist, tdAlbum, tdDuration);
    tr.addEventListener('click', () => playTrackByFilteredIndex(idx));
    libraryTbody.appendChild(tr);
  });
}

async function playTrackByFilteredIndex(filteredIdx) {
  const track = filteredTracks[filteredIdx];
  if (!track) return;

  const realIdx = tracks.findIndex((t) => t.id === track.id);
  currentIndex = realIdx;

  const url = await window.api.getFileUrl(track.filePath);
  audio.src = url;
  audio.play();

  updateNowPlaying(track);
  renderLibrary();
}

function updateNowPlaying(track) {
  npTitle.textContent = track.title;
  const artistAlbum = [track.artist, track.album].filter(Boolean).join(' — ');
  npArtistAlbum.textContent = artistAlbum;

  if (track.artwork) {
    npArtwork.src = track.artwork;
    npArtwork.style.display = 'block';
    npArtworkPlaceholder.style.display = 'none';
  } else {
    npArtwork.style.display = 'none';
    npArtworkPlaceholder.style.display = 'flex';
  }
}

function buildShuffleOrder() {
  shuffleOrder = tracks.map((_, i) => i).filter((i) => i !== currentIndex);
  for (let i = shuffleOrder.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffleOrder[i], shuffleOrder[j]] = [shuffleOrder[j], shuffleOrder[i]];
  }
  if (currentIndex >= 0) shuffleOrder.unshift(currentIndex);
}

function playNext() {
  if (tracks.length === 0) return;
  if (shuffle) {
    if (shuffleOrder.length === 0) buildShuffleOrder();
    const pos = shuffleOrder.indexOf(currentIndex);
    const nextPos = pos + 1 >= shuffleOrder.length ? 0 : pos + 1;
    currentIndex = shuffleOrder[nextPos];
  } else {
    currentIndex = (currentIndex + 1) % tracks.length;
  }
  playCurrentIndex();
}

function playPrev() {
  if (tracks.length === 0) return;
  if (audio.currentTime > 3) {
    audio.currentTime = 0;
    return;
  }
  if (shuffle) {
    if (shuffleOrder.length === 0) buildShuffleOrder();
    const pos = shuffleOrder.indexOf(currentIndex);
    const prevPos = pos - 1 < 0 ? shuffleOrder.length - 1 : pos - 1;
    currentIndex = shuffleOrder[prevPos];
  } else {
    currentIndex = (currentIndex - 1 + tracks.length) % tracks.length;
  }
  playCurrentIndex();
}

async function playCurrentIndex() {
  const track = tracks[currentIndex];
  if (!track) return;
  const url = await window.api.getFileUrl(track.filePath);
  audio.src = url;
  audio.play();
  updateNowPlaying(track);
  renderLibrary();
}

audio.addEventListener('play', () => {
  playIcon.textContent = 'pause';
});

audio.addEventListener('pause', () => {
  playIcon.textContent = 'play_arrow';
});

audio.addEventListener('timeupdate', () => {
  if (!isSeeking && isFinite(audio.duration)) {
    progressBar.value = (audio.currentTime / audio.duration) * 1000;
    timeCurrent.textContent = formatTime(audio.currentTime);
    timeTotal.textContent = formatTime(audio.duration);
  }
});

audio.addEventListener('loadedmetadata', () => {
  timeTotal.textContent = formatTime(audio.duration);
});

audio.addEventListener('ended', () => {
  if (repeat === 'one') {
    audio.currentTime = 0;
    audio.play();
  } else if (repeat === 'all') {
    playNext();
  } else {
    if (currentIndex < tracks.length - 1 || shuffle) {
      playNext();
    } else {
      playIcon.textContent = 'play_arrow';
    }
  }
});

btnPlayPause.addEventListener('click', () => {
  if (audio.paused) {
    if (!audio.src && tracks.length > 0) {
      currentIndex = 0;
      playCurrentIndex();
    } else {
      audio.play();
    }
  } else {
    audio.pause();
  }
});

btnPrev.addEventListener('click', playPrev);
btnNext.addEventListener('click', playNext);

btnShuffle.addEventListener('click', () => {
  shuffle = !shuffle;
  btnShuffle.classList.toggle('active', shuffle);
  if (shuffle) buildShuffleOrder();
});

btnRepeat.addEventListener('click', () => {
  if (repeat === 'none') {
    repeat = 'all';
    btnRepeat.classList.add('active');
    btnRepeat.querySelector('.material-symbols-rounded').textContent = 'repeat';
  } else if (repeat === 'all') {
    repeat = 'one';
    btnRepeat.querySelector('.material-symbols-rounded').textContent = 'repeat_one';
  } else {
    repeat = 'none';
    btnRepeat.classList.remove('active');
    btnRepeat.querySelector('.material-symbols-rounded').textContent = 'repeat';
  }
});

progressBar.addEventListener('mousedown', () => { isSeeking = true; });
progressBar.addEventListener('input', () => {
  if (isFinite(audio.duration)) {
    timeCurrent.textContent = formatTime((progressBar.value / 1000) * audio.duration);
  }
});
progressBar.addEventListener('change', () => {
  if (isFinite(audio.duration)) {
    audio.currentTime = (progressBar.value / 1000) * audio.duration;
  }
  isSeeking = false;
});

audio.volume = sliderToVolume(80);
volumeBar.value = 80;

function sliderToVolume(sliderVal) {
  return Math.pow(sliderVal / 100, 3);
}

function volumeToSlider(volume) {
  return Math.round(Math.pow(volume, 1 / 3) * 100);
}

async function restoreVolume() {
  const saved = await window.api.getVolume();
  audio.volume = saved;
  volumeBar.value = volumeToSlider(saved);
  updateVolumeIcon(saved);
}

let volumeSaveTimer = null;

function scheduleSaveVolume(v) {
  clearTimeout(volumeSaveTimer);
  volumeSaveTimer = setTimeout(() => window.api.saveVolume(v), 500);
}

volumeBar.addEventListener('input', () => {
  const v = sliderToVolume(volumeBar.value);
  audio.volume = v;
  audio.muted = false;
  updateVolumeIcon(v);
  scheduleSaveVolume(v);
});

btnMute.addEventListener('click', () => {
  if (audio.muted || audio.volume === 0) {
    audio.muted = false;
    if (audio.volume === 0) {
      audio.volume = prevVolume || sliderToVolume(50);
      volumeBar.value = volumeToSlider(audio.volume);
    }
    updateVolumeIcon(audio.volume);
    scheduleSaveVolume(audio.volume);
  } else {
    prevVolume = audio.volume;
    audio.muted = true;
    volumeIcon.textContent = 'volume_off';
  }
});

function updateVolumeIcon(v) {
  if (v === 0 || audio.muted) {
    volumeIcon.textContent = 'volume_off';
  } else if (v < 0.5) {
    volumeIcon.textContent = 'volume_down';
  } else {
    volumeIcon.textContent = 'volume_up';
  }
}

document.querySelector('#library-table thead th[data-sort="title"]').classList.add('sort-asc');

document.querySelectorAll('#library-table thead th[data-sort]').forEach((th) => {
  th.addEventListener('click', () => {
    const key = th.dataset.sort;
    if (sortKey === key) {
      sortDir = sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      sortKey = key;
      sortDir = 'asc';
    }
    document.querySelectorAll('#library-table thead th').forEach((h) => {
      h.classList.remove('sort-asc', 'sort-desc');
    });
    th.classList.add(sortDir === 'asc' ? 'sort-asc' : 'sort-desc');
    sortTracks();
  });
});

searchInput.addEventListener('input', () => filterTracks(searchInput.value));

btnShufflePlay.addEventListener('click', () => {
  if (tracks.length === 0) return;
  shuffle = true;
  btnShuffle.classList.add('active');
  currentIndex = Math.floor(Math.random() * tracks.length);
  buildShuffleOrder();
  playCurrentIndex();
});

btnRefresh.addEventListener('click', async () => {
  if (settings.musicFolder) {
    await loadLibrary(settings.musicFolder, true);
  }
});

document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const view = btn.dataset.view;
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    document.getElementById(`view-${view}`).classList.add('active');
  });
});

btnChooseFolder.addEventListener('click', async () => {
  const folder = await window.api.chooseFolder();
  if (folder) {
    settings.musicFolder = folder;
    folderDisplay.textContent = folder;
  }
});

themeToggle.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    settings.theme = btn.dataset.theme;
    applyTheme(settings.theme);
  });
});

btnSaveSettings.addEventListener('click', async () => {
  const previousFolder = (await window.api.getSettings()).musicFolder;
  await window.api.saveSettings(settings);
  if (settings.musicFolder) {
    const folderChanged = settings.musicFolder !== previousFolder;
    await loadLibrary(settings.musicFolder, folderChanged);
  }
  btnSaveSettings.querySelector('span:last-child').textContent = 'Saved';
  setTimeout(() => {
    btnSaveSettings.querySelector('span:last-child').textContent = 'Save Settings';
  }, 1500);
});

document.getElementById('btn-minimize').addEventListener('click', () => window.api.windowMinimize());
document.getElementById('btn-maximize').addEventListener('click', () => window.api.windowMaximize());
document.getElementById('btn-close').addEventListener('click', () => window.api.windowClose());

restoreVolume();
loadSettings();
