/**
 * SpeciesExplorer - Core Application Logic
 * Powered by iNaturalist API
 */

class SpeciesExplorer {
    constructor() {
        this.map = null;
        this.markers = null;
        this.searchTimeout = null;
        
        this.state = {
            taxonId: null,
            taxonName: null,
            days: 30
        };

        // API Endpoints
        this.INAT_AUTOCOMPLETE_API = 'https://api.inaturalist.org/v1/taxa/autocomplete';
        this.INAT_OBSERVATIONS_API = 'https://api.inaturalist.org/v1/observations';
        this.INAT_TAXA_API = 'https://api.inaturalist.org/v1/taxa/';

        this.init();
    }

    async init() {
        this.initMap();
        this.initEventListeners();
        await this.loadStateFromHash();
    }

    initMap() {
        // Initialize Leaflet map
        this.map = L.map('map', {
            center: [20, 0],
            zoom: 2,
            minZoom: 2,
            zoomControl: false
        });

        L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a> | Data by <a href="https://www.inaturalist.org">iNaturalist</a>',
            subdomains: 'abcd',
            maxZoom: 20
        }).addTo(this.map);

        L.control.zoom({ position: 'bottomright' }).addTo(this.map);

        // Initialize Marker Cluster Group
        this.markers = L.markerClusterGroup({
            disableClusteringAtZoom: 16,
            spiderfyOnMaxZoom: true,
            showCoverageOnHover: true,
            zoomToBoundsOnClick: true,
            maxClusterRadius: 80
        });
        
        this.map.addLayer(this.markers);

        // Add click listener for "What's here?" feature
        this.map.on('click', (e) => this.exploreLocation(e.latlng));
    }

    initEventListeners() {
        const searchInput = document.getElementById('species-search');
        const searchResults = document.getElementById('search-results');
        const daysInput = document.getElementById('days-input');

        searchInput.addEventListener('input', (e) => {
            clearTimeout(this.searchTimeout);
            const query = e.target.value.trim();

            if (query.length < 2) {
                searchResults.classList.add('hidden');
                return;
            }

            this.searchTimeout = setTimeout(() => this.suggestSpecies(query), 300);
        });

        // Search when Enter is pressed in search bar
        searchInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                const query = searchInput.value.trim();
                if (query.length >= 2) this.searchSpecies(query);
            }
        });

        // Search button click
        document.getElementById('search-submit').addEventListener('click', () => {
            const query = searchInput.value.trim();
            if (query.length >= 2) this.searchSpecies(query);
        });

        daysInput.addEventListener('change', () => {
            this.state.days = parseInt(daysInput.value) || 30;
            if (this.state.taxonId) {
                this.searchObservations();
            }
        });

        daysInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.state.days = parseInt(daysInput.value) || 30;
                if (this.state.taxonId) {
                    this.searchObservations();
                }
            }
        });

        // Close search results when clicking outside
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.search-container')) {
                searchResults.classList.add('hidden');
            }
        });

        document.getElementById('locate-me').addEventListener('click', () => {
            this.map.locate({ setView: true, maxZoom: 10 });
        });

        document.getElementById('toggle-layer').addEventListener('click', () => {
            alert("Marker clustering is currently active based on iNaturalist data!");
        });

        window.addEventListener('popstate', async (event) => {
            if (event.state) {
                this.state = event.state;
                document.getElementById('days-input').value = this.state.days;
                document.getElementById('species-search').value = this.state.taxonName;
                await this.searchObservations();
            } else {
                this.resetState();
            }
        });
    }

    async suggestSpecies(query) {
        const loading = document.getElementById('search-loading');
        const resultsBox = document.getElementById('search-results');
        
        loading.classList.remove('hidden');

        try {
            const response = await fetch(`${this.INAT_AUTOCOMPLETE_API}?q=${encodeURIComponent(query)}&per_page=8`);
            const data = await response.json();

            resultsBox.innerHTML = '';
            
            if (data.results.length === 0) {
                resultsBox.innerHTML = '<div class="search-item">No species found</div>';
            } else {
                data.results.forEach(taxon => {
                    const div = document.createElement('div');
                    div.className = 'search-item';
                    const commonName = taxon.preferred_common_name || '';
                    const scientificName = taxon.name || '';
                    
                    div.innerHTML = `
                        <h4>${commonName || scientificName}</h4>
                        <p>${scientificName} (${taxon.rank})</p>
                    `;
                    div.onclick = () => this.selectSpecies(taxon);
                    resultsBox.appendChild(div);
                });
            }

            resultsBox.classList.remove('hidden');
        } catch (error) {
            console.error('Search error:', error);
        } finally {
            loading.classList.add('hidden');
        }
    }

    async selectSpecies(taxon) {
        const resultsBox = document.getElementById('search-results');
        resultsBox.classList.add('hidden');

        this.state.taxonId = taxon.id;
        this.state.taxonName = taxon.preferred_common_name || taxon.name;
        document.getElementById('species-search').value = this.state.taxonName;

        this.updateUI(taxon);
        await this.searchObservations();
    }

    // Quick search from chips
    async searchSpecies(name) {
        const searchInput = document.getElementById('species-search');
        searchInput.value = name;
        
        try {
            const response = await fetch(`${this.INAT_AUTOCOMPLETE_API}?q=${encodeURIComponent(name)}&per_page=1`);
            const data = await response.json();
            if (data.results.length > 0) {
                this.selectSpecies(data.results[0]);
            }
        } catch (error) {
            console.error('Quick search error:', error);
        }
    }

    updateUI(taxon) {
        const introPanel = document.getElementById('intro-panel');
        const infoPanel = document.getElementById('info-panel');
        
        introPanel.classList.add('hidden');
        infoPanel.classList.remove('hidden');

        document.getElementById('common-name').textContent = taxon.preferred_common_name || taxon.name;
        document.getElementById('scientific-name').textContent = taxon.name;
        
        if (taxon.observations_count) {
            document.getElementById('stat-count').textContent = taxon.observations_count.toLocaleString();
        } else {
            document.getElementById('stat-count').textContent = "Searching...";
        }
        
        // iNaturalist rank logic
        let classRank = '-';
        if (taxon.ancestors) {
            const classTaxon = taxon.ancestors.find(a => a.rank === 'class');
            if (classTaxon) classRank = classTaxon.name;
        }
        document.getElementById('stat-class').textContent = classRank;
        
        // Update Image
        const image = document.getElementById('species-image');
        if (taxon.default_photo) {
            if (taxon.default_photo.medium_url) {
                image.src = taxon.default_photo.medium_url;
            } else if (taxon.default_photo.square_url) {
                image.src = taxon.default_photo.square_url.replace('square', 'medium');
            } else {
                image.src = taxon.default_photo.url; // Use any available URL
            }
        } else {
            image.src = 'https://images.unsplash.com/photo-1518173946687-a4c8892bbd9f?auto=format&fit=crop&q=80&w=800';
        }

        // View on iNaturalist
        document.getElementById('view-gbif').innerHTML = '<i class="ph ph-arrow-square-out"></i> View on iNaturalist';
        document.getElementById('view-gbif').onclick = () => {
            window.open(`https://www.inaturalist.org/taxa/${taxon.id}`, '_blank');
        };
        
        // We'll update the taxonomy steps using full taxon info if needed, but autocomplete has basic ancestors
    }

    async searchObservations() {
        if (!this.state.taxonId) return;

        this.updateUrlHash();
        this.markers.clearLayers();

        const endDate = new Date();
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - this.state.days);
        
        const formattedStartDate = this.formatDate(startDate);
        const formattedEndDate = this.formatDate(endDate);

        document.getElementById('stat-count').textContent = 'Loading observations...';

        try {
            await this.fetchObservationPages(formattedStartDate, formattedEndDate);
            
            const totalMarkers = this.markers.getLayers().length;
            document.getElementById('stat-count').textContent = `${totalMarkers} (Past ${this.state.days} days)`;

            if (totalMarkers > 0) {
                const bounds = this.markers.getBounds();
                if (bounds.isValid()) {
                    this.map.fitBounds(bounds, { padding: [50, 50], maxZoom: 10 });
                }
            } else {
                document.getElementById('stat-count').textContent = 'No recent observations';
            }
        } catch (error) {
            console.error('Error fetching observations:', error);
            document.getElementById('stat-count').textContent = 'Error';
        }
    }

    formatDate(date) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    async fetchObservationPages(startDate, endDate, page = 1, totalFetched = 0) {
        const perPage = 200;
        const url = `${this.INAT_OBSERVATIONS_API}?taxon_id=${this.state.taxonId}&d1=${startDate}&d2=${endDate}&per_page=${perPage}&page=${page}&return_bounds=true&order=desc&order_by=observed_on`;
        
        const response = await fetch(url);
        if (!response.ok) throw new Error('Network error');
        
        const data = await response.json();
        const newMarkers = [];
        
        data.results.forEach(observation => {
            const marker = this.createObservationMarker(observation);
            if (marker) newMarkers.push(marker);
        });
        
        // Add markers in bulk for better performance
        if (newMarkers.length > 0) {
            this.markers.addLayers(newMarkers);
            // Update UI count incrementally
            const currentTotal = this.markers.getLayers().length;
            document.getElementById('stat-count').textContent = `Loaded ${currentTotal}...`;
        }
        
        const newTotalFetched = totalFetched + data.results.length;
        
        // Limit to 2 pages (400 markers) for much faster performance
        if (data.page < data.total_pages && data.page < 2 && newTotalFetched < 400) {
            await this.fetchObservationPages(startDate, endDate, page + 1, newTotalFetched);
        }
    }

    createObservationMarker(observation) {
        if (!observation.geojson || !observation.geojson.coordinates) return null;
        
        const lng = observation.geojson.coordinates[0];
        const lat = observation.geojson.coordinates[1];
        
        if (!isFinite(lat) || !isFinite(lng)) return null;
        
        const marker = L.marker([lat, lng]);
        
        let popupContent = `<div class="location-popup">
            <h4 style="border:none; margin-bottom:4px;">${this.state.taxonName}</h4>
            <div style="font-size:0.8rem; color:var(--text-secondary); margin-bottom: 8px;">
                Observed on: ${new Date(observation.observed_on).toLocaleDateString()}<br>
                Observer: ${observation.user ? observation.user.login : 'Unknown'}<br>
                Quality: ${observation.quality_grade}
            </div>`;
        
        if (observation.photos && observation.photos.length > 0) {
            popupContent += `<img src="${observation.photos[0].url.replace('square', 'small')}" alt="Observation" style="width:100%; border-radius:8px; margin-bottom:8px;">`;
        }
        
        popupContent += `<a href="https://www.inaturalist.org/observations/${observation.id}" target="_blank" style="color:var(--accent); font-size:0.85rem; text-decoration:none;">View Details &rarr;</a>
            </div>`;
            
        marker.bindPopup(popupContent);
        return marker;
    }

    async exploreLocation(latlng) {
        // "What's here" using iNaturalist
        const radius = 50; // km
        const lat = latlng.lat;
        const lng = latlng.lng;

        const popup = L.popup()
            .setLatLng(latlng)
            .setContent('<div class="popup-loading">Discovering species nearby...</div>')
            .openOn(this.map);

        try {
            // Fetch recent observations in this area
            const url = `${this.INAT_OBSERVATIONS_API}?lat=${lat}&lng=${lng}&radius=${radius}&per_page=10&order_by=observed_on`;
            const response = await fetch(url);
            const data = await response.json();

            if (data.results && data.results.length > 0) {
                let html = `<div class="location-popup">
                    <h4>Recent Sightings Nearby</h4>
                    <ul class="popup-species-list">`;
                
                // Get unique species from recent observations
                const uniqueTaxa = [];
                data.results.forEach(obs => {
                    if (obs.taxon && !uniqueTaxa.find(t => t.id === obs.taxon.id)) {
                        uniqueTaxa.push(obs.taxon);
                    }
                });
                
                for (const taxon of uniqueTaxa.slice(0, 5)) {
                    html += `<li onclick="app.selectSpecies({id: ${taxon.id}, name: '${taxon.name}', preferred_common_name: '${taxon.preferred_common_name || ''}'})">
                        <span>${taxon.preferred_common_name || taxon.name}</span>
                        <small>${taxon.name}</small>
                    </li>`;
                }
                
                html += `</ul></div>`;
                popup.setContent(html);
            } else {
                popup.setContent('<div class="popup-loading">No recent observations found in this immediate area.</div>');
            }
        } catch (error) {
            console.error("Explore error:", error);
            popup.setContent('<div class="popup-loading">Error searching area.</div>');
        }
    }

    updateUrlHash() {
        if (this.state.taxonId) {
            const hashValue = encodeURIComponent(JSON.stringify(this.state));
            history.pushState(this.state, '', `#${hashValue}`);
        }
    }

    async loadStateFromHash() {
        const hash = window.location.hash;
        if (hash && hash.length > 1) {
            try {
                const decodedHash = decodeURIComponent(hash.slice(1));
                const stateObj = JSON.parse(decodedHash);
                
                if (stateObj && stateObj.taxonId) {
                    this.state = stateObj;
                    document.getElementById('days-input').value = this.state.days;
                    document.getElementById('species-search').value = this.state.taxonName;
                    
                    // Fetch full taxon info to update UI
                    const response = await fetch(`${this.INAT_TAXA_API}${this.state.taxonId}`);
                    const data = await response.json();
                    if(data.results.length > 0) {
                        this.updateUI(data.results[0]);
                    }
                    
                    await this.searchObservations();
                }
            } catch (error) {
                console.error('Error parsing hash state:', error);
            }
        }
    }

    resetState() {
        this.state = { taxonId: null, taxonName: null, days: 30 };
        document.getElementById('species-search').value = '';
        this.markers.clearLayers();
        document.getElementById('intro-panel').classList.remove('hidden');
        document.getElementById('info-panel').classList.add('hidden');
    }
}

// Initialize App
const app = new SpeciesExplorer();
window.app = app;
