// Deklarasi Global untuk menyimpan hasil lengkap setelah semua API dipanggil
let videoDataCache = []; 

document.addEventListener('DOMContentLoaded', () => {
    // Ambil referensi elemen dengan aman
    const searchForm = document.getElementById('searchForm');
    const filterControls = document.getElementById('filterControls');
    const applySortButton = document.getElementById('applySortButton');
    
    // PERBAIKAN: Komentari atau hapus logika penyembunyian awal ini 
    // agar kontrol filter langsung terlihat (berkat perbaikan di style.css).
    // if (filterControls && filterControls.style.display !== 'none') {
    //     filterControls.style.display = 'none';
    // }


    // Listener untuk form pencarian utama
    if (searchForm) {
        searchForm.addEventListener('submit', function (e) {
            e.preventDefault();

            const keyword = document.getElementById('keyword').value.trim();
            const country = document.getElementById('country').value;
            const startDate = document.getElementById('startDate').value;
            const endDate = document.getElementById('endDate').value;
            
            if (!keyword || !startDate || !endDate) {
                alert('Masukkan kata kunci dan pilih rentang tanggal!');
                return;
            }
            
            // Sembunyikan filter saat proses loading dimulai (opsional)
            if (filterControls) {
                // filterControls.style.display = 'none'; // Dapat dihapus jika ingin tetap terlihat
            }
            document.getElementById('results').innerHTML = '<p style="text-align:center; color:#50fa7b;">Sedang memuat data video...</p>';

            searchTrendingVideos(keyword, country, startDate, endDate);
        });
    }

    // Listener untuk tombol "Terapkan Urutan" (Sorting di sisi klien)
    if (applySortButton) {
        applySortButton.addEventListener('click', function() {
            if (videoDataCache.length > 0) {
                const sortField = document.getElementById('sortField').value;
                const sortDirection = document.getElementById('sortDirection').value;
                
                // Urutkan ulang data dari cache
                const sortedVideos = sortVideos([...videoDataCache], sortField, sortDirection);
                
                // Tampilkan hasil yang sudah diurutkan
                displayResults(sortedVideos);
            }
        });
    }
});


/**
 * Panggilan API search.list: maxResults diubah menjadi 50.
 */
function searchTrendingVideos(keyword, country, startDate, endDate) {
  // PENTING: Ganti dengan API Key Anda yang VALID!
  const apiKey = 'AIzaSyCnTP39HXGaZSjx57jDyoBV-0Uw1LXB83g'; 

  const publishedAfter = `${startDate}T00:00:00Z`;
  const publishedBefore = `${endDate}T23:59:59Z`;

  // maxResults diubah menjadi 50
  const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet,id&q=${encodeURIComponent(
    keyword
  )}&regionCode=${country}&type=video&maxResults=25&publishedAfter=${publishedAfter}&publishedBefore=${publishedBefore}&key=${apiKey}`;

  fetch(searchUrl)
    .then((response) => {
        if (!response.ok) throw new Error(`HTTP Error: ${response.status}`);
        return response.json();
    })
    .then((data) => {
      if (data.items && data.items.length > 0) {
        const videoIds = data.items
          .filter(item => item.id && item.id.videoId) 
          .map((item) => item.id.videoId);
        
        return fetchVideoStatistics(data.items, videoIds.join(','), apiKey); 
      } else {
        const resultsDiv = document.getElementById('results');
        resultsDiv.innerHTML = '<p>Tidak ada hasil ditemukan.</p>';
        return { items: [] }; 
      }
    })
    .then((videoData) => {
        const filterControls = document.getElementById('filterControls');
        // Data lengkap disimpan ke cache
        videoDataCache = videoData.items; 
        
        // Terapkan urutan default (VPH descending) untuk tampilan pertama
        const sortedVideos = sortVideos(videoDataCache, 'vph', 'desc');

        displayResults(sortedVideos);
        
        // Tampilkan kontrol filter setelah hasil pertama ditampilkan
        if (videoDataCache.length > 0 && filterControls) {
             filterControls.style.display = 'block'; // JIKA filterControls disembunyikan di awal, baris ini akan menampilkannya
        }
    })
    .catch((error) => {
      console.error('Error fetching data:', error);
      alert('Terjadi kesalahan saat mengambil data.');
      document.getElementById('results').innerHTML = '<p style="text-align:center; color:#ff79c6;">Gagal memuat data. Periksa API Key, kuota, atau koneksi internet.</p>';
      const filterControls = document.getElementById('filterControls');
      if (filterControls) {
         filterControls.style.display = 'none';
      }
    });
}

/**
 * Panggilan API videos.list dan kemudian channel.list, mengintegrasikan VPH dan Subscriber.
 */
async function fetchVideoStatistics(searchItems, videoIds, apiKey) {
    if (!videoIds) return { items: [] };
    const statsUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${videoIds}&key=${apiKey}`;
    
    try {
        // Panggilan 1: Ambil statistik video
        const statsResponse = await fetch(statsUrl);
        if (!statsResponse.ok) throw new Error(`Videos API Error: ${statsResponse.status}`);
        const statsData = await statsResponse.json();

        if (!statsData.items) return { items: [] };

        const videos = statsData.items;
        const channelIds = new Set();
        
        // Langkah Pra-proses: Gabungkan data Channel ID dan hitung VPH
        videos.forEach(video => {
            const matchingItem = searchItems.find(item => item.id && item.id.videoId === video.id);
            if (matchingItem && matchingItem.snippet) {
                video.snippet.channelId = matchingItem.snippet.channelId;
                channelIds.add(matchingItem.snippet.channelId);
                
                // Hitung dan simpan VPH
                const viewCount = parseInt(video.statistics.viewCount || 0);
                const publishedDate = new Date(video.snippet.publishedAt);
                const currentTime = new Date();
                const timeDifferenceMs = currentTime - publishedDate;
                const hoursPublished = timeDifferenceMs / (1000 * 60 * 60); 
                video.calculatedVph = hoursPublished > 0 ? (viewCount / hoursPublished) : viewCount;
            }
        });

        // Panggilan 2: Ambil statistik Channel (Subscriber Count)
        const subscriberCache = await fetchChannelSubscribers([...channelIds].join(','), apiKey);
        
        // Gabungkan Subscriber Count ke data video
        videos.forEach(video => {
            const channelId = video.snippet.channelId;
            video.statistics.subscriberCount = subscriberCache[channelId] || 0; 
        });

        return { items: videos };

    } catch (error) {
        console.error("Error in fetchVideoStatistics:", error);
        throw error; // Propagasi error ke rantai catch utama
    }
}

/**
 * Mengambil jumlah subscriber untuk satu atau lebih Channel ID.
 */
async function fetchChannelSubscribers(channelIds, apiKey) {
    if (!channelIds) return {};

    const channelUrl = `https://www.googleapis.com/youtube/v3/channels?part=statistics&id=${channelIds}&key=${apiKey}`;

    try {
        const response = await fetch(channelUrl);
        if (!response.ok) throw new Error(`Channels API Error: ${response.status}`);
        const data = await response.json();
        
        const subscribers = {};
        if (data.items) {
            data.items.forEach(channel => {
                subscribers[channel.id] = channel.statistics.subscriberCount ? parseInt(channel.statistics.subscriberCount) : 0;
            });
        }
        return subscribers;

    } catch (error) {
        console.error("Error in fetchChannelSubscribers:", error);
        return {}; 
    }
}

/**
 * Fungsi Cepat untuk mengurutkan video berdasarkan kriteria di sisi klien (JavaScript).
 */
function sortVideos(videos, field, direction) {
    const isAsc = direction === 'asc';

    const sortedVideos = [...videos]; // Buat salinan array
    
    sortedVideos.sort((a, b) => {
        let valA, valB;

        switch (field) {
            case 'views':
                valA = parseInt(a.statistics.viewCount || 0);
                valB = parseInt(b.statistics.viewCount || 0);
                break;
            case 'subscribers':
                valA = parseInt(a.statistics.subscriberCount || 0);
                valB = parseInt(b.statistics.subscriberCount || 0);
                break;
            case 'vph':
                valA = a.calculatedVph || 0; 
                valB = b.calculatedVph || 0;
                break;
            case 'date':
                valA = new Date(a.snippet.publishedAt).getTime();
                valB = new Date(b.snippet.publishedAt).getTime();
                break;
            default:
                return 0;
        }

        if (valA < valB) return isAsc ? -1 : 1;
        if (valA > valB) return isAsc ? 1 : -1;
        return 0;
    });

    return sortedVideos;
}

/**
 * Menampilkan hasil video ke DOM.
 */
function displayResults(videos) {
  const resultsDiv = document.getElementById('results');
  resultsDiv.innerHTML = '';
  const currentTime = new Date(); 

  if (!videos || videos.length === 0) {
    resultsDiv.innerHTML = '<p>Tidak ada hasil ditemukan.</p>';
    return;
  }

  const dateFormatter = new Intl.DateTimeFormat('id-ID', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  videos.forEach((video) => {
    if (!video.statistics || !video.snippet) {
        return; 
    }
    
    const videoId = video.id; 
    const title = video.snippet.title;
    const channelTitle = video.snippet.channelTitle;
    const thumbnail = video.snippet.thumbnails.medium.url;
    const viewCount = parseInt(video.statistics.viewCount || 0);
    const subscriberCount = parseInt(video.statistics.subscriberCount || 0);
    
    const publishedDate = video.snippet.publishedAt ? new Date(video.snippet.publishedAt) : new Date();
    const formattedDate = dateFormatter.format(publishedDate);
    
    const vph = (video.calculatedVph || 0).toFixed(2);
        
    const videoItem = document.createElement('div');
    videoItem.classList.add('video-item');

    videoItem.innerHTML = `
      <img src="${thumbnail}" alt="${title}">
      <div>
        <h3>${title}</h3>
        <p><strong>Channel:</strong> ${channelTitle}</p>
        <p><strong>Subscriber:</strong> ${subscriberCount.toLocaleString()}</p>
        <p><strong>Diunggah:</strong> ${formattedDate}</p>
        <p>
          <strong>Penayangan:</strong> ${viewCount.toLocaleString()} 
          | <strong>VPH (Views/Jam):</strong> ${vph.toLocaleString()}
        </p>
        <button class="watch-button" data-videoid="${videoId}">Tonton di YouTube</button>
      </div>
    `;

    // Event listener untuk tombol 'Tonton di YouTube'
    videoItem.querySelector('.watch-button').addEventListener('click', () => {
        window.open(`https://www.youtube.com/watch?v=${videoId}`, '_blank');
    });

    resultsDiv.appendChild(videoItem);
  });
}