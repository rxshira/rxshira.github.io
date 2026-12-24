import React, { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, CircleMarker, Polyline, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import type { MapViewProps } from './MapView';

// Bundlers rewrite asset URLs, which breaks Leaflet's default icon path
// detection. Point it at the bundled images explicitly.
delete (L.Icon.Default.prototype as L.Icon.Default & { _getIconUrl?: unknown })._getIconUrl;
L.Icon.Default.mergeOptions({ iconRetinaUrl: markerIcon2x, iconUrl: markerIcon, shadowUrl: markerShadow });

/** Decodes a precision-5 encoded polyline (the format used by OSRM and, historically, Google). */
const decodePolyline = (encoded: string): [number, number][] => {
  const points: [number, number][] = [];
  let index = 0, lat = 0, lng = 0;
  while (index < encoded.length) {
    for (let axis = 0; axis < 2; axis++) {
      let result = 0, shift = 0, byte: number;
      do {
        byte = encoded.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20 && index < encoded.length);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta; else lng += delta;
    }
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
};

const IBM_LOCATION: [number, number] = [37.2144, -121.7825];

const ibmIcon = L.divIcon({
  className: '',
  html: '<div style="width:16px;height:16px;background:#1f6abf;border:2px solid #fff;"></div>',
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

// OSM's standard tiles are light; invert them for the site's dark look.
// Only the tile pane is filtered, so markers and the route keep their colours.
const DARK_TILES_CSS = `
.carpool-map .leaflet-tile-pane { filter: invert(1) hue-rotate(180deg) brightness(0.9) contrast(0.9) grayscale(0.4); }
.carpool-map .leaflet-control-attribution { background: rgba(0,0,0,0.6); color: #888; }
.carpool-map .leaflet-control-attribution a { color: #bbb; }
`;

// isolation keeps Leaflet's internal z-indexes (400-1000) from covering the
// page's overlays (legend, panels) that sit on top of the map.
const containerStyle: React.CSSProperties = { width: '100%', height: '100%', background: '#050505', isolation: 'isolate', zIndex: 0 };

/** Re-centres the map whenever the requested centre actually changes (by value). */
const Recenter: React.FC<{ lat: number; lng: number }> = ({ lat, lng }) => {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], map.getZoom(), { animate: true });
  }, [lat, lng, map]);
  return null;
};

/** Zooms to fit a newly shown route. */
const FitRoute: React.FC<{ path: [number, number][] }> = ({ path }) => {
  const map = useMap();
  useEffect(() => {
    if (path.length > 1) map.fitBounds(L.latLngBounds(path), { padding: [40, 40] });
  }, [path, map]);
  return null;
};

const LeafletMap: React.FC<MapViewProps> = ({ markers = [], routePolyline, onMarkerClick, center: centerOverride }) => {
  const center = useMemo(() => {
    if (centerOverride) return centerOverride;
    const me = markers.find(m => m.isMe) ?? markers[0];
    if (me) return { lat: me.lat, lng: me.lng };
    return { lat: IBM_LOCATION[0], lng: IBM_LOCATION[1] };
  }, [markers, centerOverride]);

  const path = useMemo(() => {
    if (!routePolyline) return [];
    try {
      return decodePolyline(routePolyline);
    } catch (e) {
      console.error('Polyline decoding failed', e);
      return [];
    }
  }, [routePolyline]);

  // SVG has no z-index: draw "me" and the selected marker last so they sit on top.
  const ordered = useMemo(
    () => [...markers].sort((a, b) => (a.isMe ? 2 : a.isSelected ? 1 : 0) - (b.isMe ? 2 : b.isSelected ? 1 : 0)),
    [markers],
  );

  return (
    <>
      <style>{DARK_TILES_CSS}</style>
      <MapContainer
        className="carpool-map"
        center={[center.lat, center.lng]}
        zoom={11}
        zoomControl={false}
        style={containerStyle}
      >
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          maxZoom={19}
        />
        <Recenter lat={center.lat} lng={center.lng} />

        {/* IBM Destination */}
        <Marker position={IBM_LOCATION} icon={ibmIcon} zIndexOffset={1000}>
          <Tooltip>IBM SVL (555 Bailey Ave)</Tooltip>
        </Marker>

        {/* Intern Markers */}
        {ordered.map(m => {
          let color = m.type === 'driver' ? '#3b82f6' : '#ff006e';
          if (m.isMe) color = '#facc15';
          const isFilled = m.isMe || m.isMatched || (m.type === 'driver' && m.isFull);
          return (
            <CircleMarker
              key={m.id ?? `${m.lat},${m.lng}`}
              center={[m.lat, m.lng]}
              radius={m.isSelected ? 9 : 7}
              pathOptions={{ color, weight: 2, fillColor: color, fillOpacity: isFilled ? 1 : 0.15 }}
              eventHandlers={{ click: () => onMarkerClick?.(m.id) }}
            >
              {m.name && <Tooltip>{m.name}</Tooltip>}
            </CircleMarker>
          );
        })}

        {path.length > 1 && (
          <>
            <Polyline positions={path} pathOptions={{ color: '#FF2D78', opacity: 0.8, weight: 3 }} />
            <FitRoute path={path} />
          </>
        )}
      </MapContainer>
    </>
  );
};

export default LeafletMap;
