
import { useEffect } from 'react';
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Circle,
  Popup,
  Polyline,
  useMap,
} from 'react-leaflet';
import type { LatLngBoundsExpression } from 'leaflet';

interface Destination {
  latitude: number;
  longitude: number;
  name: string;
}

interface LocationMapProps {
  loc: {
    latitude: number;
    longitude: number;
    accuracy: number;
    mode: string;
    source: string;
  } | null;

  destination?: Destination | null;
  route?: [number, number][] | null;
}

function MapUpdater({
  loc,
  destination,
  route,
}: LocationMapProps) {
  const map = useMap();

  useEffect(() => {
    if (route && route.length > 1) {
      const bounds: LatLngBoundsExpression = route;
      map.fitBounds(bounds, {
        padding: [40, 40],
        maxZoom: 17,
        animate: true,
      });
    } else if (loc) {
      map.setView(
        [loc.latitude, loc.longitude],
        17,
        { animate: true }
      );
    } else if (destination) {
      map.setView(
        [destination.latitude, destination.longitude],
        16,
        { animate: true }
      );
    }
  }, [loc, destination, route, map]);

  return null;
}

export default function LocationMap({
  loc,
  destination = null,
  route = null,
}: LocationMapProps) {
  const position: [number, number] = loc
    ? [loc.latitude, loc.longitude]
    : [20, 0];

  return (
    <div className="navis-map">
      <MapContainer
        center={position}
        zoom={loc ? 17 : 2}
        scrollWheelZoom={true}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <MapUpdater
          loc={loc}
          destination={destination}
          route={route}
        />

        {loc && (
          <>
            {loc.accuracy > 0 && (
              <Circle
                center={position}
                radius={loc.accuracy}
                pathOptions={{
                  color: '#26bba8',
                  fillColor: '#26bba8',
                  fillOpacity: 0.12,
                }}
              />
            )}

            <CircleMarker
              center={position}
              radius={9}
              pathOptions={{
                color: '#ffffff',
                weight: 3,
                fillColor: '#26bba8',
                fillOpacity: 1,
              }}
            >
              <Popup>
                <strong>Your NAVIS position</strong>
                <br />
                Latitude: {loc.latitude.toFixed(6)}
                <br />
                Longitude: {loc.longitude.toFixed(6)}
                <br />
                Accuracy: ±{Math.round(loc.accuracy)} m
                <br />
                Mode: {loc.mode}
              </Popup>
            </CircleMarker>
          </>
        )}

        {route && route.length > 1 && (
          <Polyline
            positions={route}
            pathOptions={{
              color: '#1677ff',
              weight: 6,
              opacity: 0.85,
            }}
          />
        )}

        {destination && (
          <CircleMarker
            center={[
              destination.latitude,
              destination.longitude,
            ]}
            radius={10}
            pathOptions={{
              color: '#ffffff',
              weight: 3,
              fillColor: '#f04452',
              fillOpacity: 1,
            }}
          >
            <Popup>
              <strong>Destination</strong>
              <br />
              {destination.name}
            </Popup>
          </CircleMarker>
        )}
      </MapContainer>
    </div>
  );
}
