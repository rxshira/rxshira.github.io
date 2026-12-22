import React, { Suspense, lazy } from 'react';

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  name?: string;
  type: 'driver' | 'rider';
  isMe?: boolean;
  isMatched?: boolean;
  isSelected?: boolean;
  isFull?: boolean;
}

export interface MapViewProps {
  markers?: MapMarker[];
  /** Precision-5 encoded polyline (OSRM `geometries=polyline`). */
  routePolyline?: string;
  onMarkerClick?: (id: string) => void;
  center?: { lat: number, lng: number } | null;
}

// Leaflet (+ its CSS) is split into its own chunk and only fetched when a map
// is actually rendered, so other pages don't pay for it.
const LeafletMap = lazy(() => import('./LeafletMap'));

const Loading = () => (
  <div className="w-full h-full bg-[#050505] flex items-center justify-center">
    <div className="text-pink animate-pulse font-bold text-[10px] uppercase tracking-widest font-mono">
      Establishing Link...
    </div>
  </div>
);

const MapView: React.FC<MapViewProps> = (props) => (
  <Suspense fallback={<Loading />}>
    <LeafletMap {...props} />
  </Suspense>
);

export default MapView;
