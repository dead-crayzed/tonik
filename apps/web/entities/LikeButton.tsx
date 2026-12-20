import { Heart } from 'lucide-react';
import { useSession } from '../app/context';
export default function LikeButton({ id, title }: { id: string; title: string }) {
  const { library, like } = useSession();
  const liked = library.favorites.includes(id);
  return (
    <button
      className="icon like"
      aria-label={(liked ? 'Удалить из избранного: ' : 'В избранное: ') + title}
      aria-pressed={liked}
      onClick={() => like(id)}
    >
      <Heart fill={liked ? 'currentColor' : 'none'} />
    </button>
  );
}
