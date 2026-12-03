import { cleanup, type JSX } from 'nsh';

/** Business source ownership; renders no view and adds no focus stop. */
export function SourceFocus(props: {
  onRemoved: () => void;
  render: (events: { onFocus: () => void; onBlur: () => void }) => JSX.Element;
}) {
  let focused = false;
  cleanup(() => {
    if (focused) props.onRemoved();
  });
  return props.render({
    onFocus: () => {
      focused = true;
    },
    onBlur: () => {
      focused = false;
    },
  });
}
