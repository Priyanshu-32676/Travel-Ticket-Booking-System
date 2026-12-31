import { useReveal } from '../../hooks/useInView';

// Slides its content in once, when it is scrolled to. order: a small delay, for cards that stand side by side.
export default function Reveal({ as: Tag = 'div', order = 0, style, ...rest }) {
  const ref = useReveal();
  return <Tag ref={ref} style={order ? { ...style, transitionDelay: `${order * 70}ms` } : style} {...rest} />;
}
