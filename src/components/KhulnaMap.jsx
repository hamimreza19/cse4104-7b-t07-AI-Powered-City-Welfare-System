import { MapContainer, TileLayer, Marker, Popup, useMapEvents } from 'react-leaflet';
import L from 'leaflet';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

function LocationSelector({ onSelect }) {
  useMapEvents({
    click(e) {
      if (onSelect) {
        onSelect({
          lat: Number(e.latlng.lat.toFixed(6)),
          lng: Number(e.latlng.lng.toFixed(6)),
        });
      }
    },
  });
  return null;
}

export default function KhulnaMap({
  markers = [],
  selectedPos = null,
  onSelectPos = null,
  height = '320px',
}) {
  const khulnaCenter = [22.8456, 89.5403];

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200" style={{ height }}>
      <MapContainer center={khulnaCenter} zoom={13} className="h-full w-full z-0">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {onSelectPos && <LocationSelector onSelect={onSelectPos} />}
        {selectedPos && (
          <Marker position={[selectedPos.lat, selectedPos.lng]}>
            <Popup>
              Selected Location ({selectedPos.lat}, {selectedPos.lng})
            </Popup>
          </Marker>
        )}
        {markers.map((m, idx) => (
          <Marker key={m.id || idx} position={[Number(m.lat), Number(m.lng)]}>
            <Popup>
              <div className="text-xs">
                <p className="font-bold">{m.title}</p>
                {m.status && <p className="capitalize text-gray-600">Status: {m.status}</p>}
                {m.area && <p className="text-gray-500">{m.area}</p>}
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
