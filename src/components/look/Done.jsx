import SuccessTick from '../common/SuccessTick';
import Landscape from './Landscape';

// Something has been done and the server said so: the tick over the road that now lies open.
export default function Done({ type, title, heading: Heading = 'h1', children }) {
  return (
    <div className="v-done">
      <Landscape type={type} moving />
      <div className="v-done-words"><SuccessTick className="h-[84px] w-[84px]" /><Heading className="v-done-title">{title}</Heading>{children}</div>
    </div>
  );
}
