import { useSession } from '../../app/context';
import { Empty, Loading } from '../../shared/ui';
export default function Gate() {
  const { open, ready } = useSession();
  if (!ready) return <Loading />;
  return (
    <Empty title="Твоя библиотека">
      <p>Войди для доступа к плейлистам, истории и подпискам.</p>
      <button className="btn ink" onClick={() => open({ type: 'auth' })}>
        Войти в tonik
      </button>
    </Empty>
  );
}
