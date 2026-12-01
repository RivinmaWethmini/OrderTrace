import { Package } from 'lucide-react';
import { useState } from 'react';

interface ProductVisualProps {
  src?: string | null;
  alt: string;
  sku?: string | null;
  category?: string;
  className?: string;
}

/**
 * Zero-Broken-Image visual component with graceful architectural fallback
 * when a catalogue product does not have an uploaded photograph.
 */
export function ProductVisual({
  src,
  alt,
  sku,
  category,
  className = 'w-full h-44',
}: ProductVisualProps) {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <div className={`relative overflow-hidden bg-[#E4EDF5]/50 ${className}`}>
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col items-center justify-center bg-gradient-to-br from-[#14243B] via-[#1C3352] to-[#167D8D]/85 p-4 text-center text-[#F8F6F0] ${className}`}
      role="img"
      aria-label={alt}
    >
      <Package className="mb-2 h-6 w-6 text-[#C7A875]" strokeWidth={1.5} />
      <p className="line-clamp-2 max-w-[16ch] text-xs font-medium leading-snug text-white">
        {alt}
      </p>
      {(sku || category) && (
        <p className="mt-1 font-mono text-[11px] text-[#E4EDF5]/80">
          {sku || category}
        </p>
      )}
    </div>
  );
}
