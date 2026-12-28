import { Star } from 'lucide-react';

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  const rounded = Math.round(value);
  return (
    <span className="stars" role="img" aria-label={`Rated ${value.toFixed(1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          size={size}
          className={i <= rounded ? 'star-filled' : 'star-empty'}
          fill={i <= rounded ? 'currentColor' : 'none'}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

export function stockBadge(stock: number): { label: string; kind: 'in' | 'low' | 'out' } {
  if (stock <= 0) return { label: 'Out of Stock', kind: 'out' };
  if (stock <= 5) return { label: `Only ${stock} left`, kind: 'low' };
  return { label: 'In Stock', kind: 'in' };
}
