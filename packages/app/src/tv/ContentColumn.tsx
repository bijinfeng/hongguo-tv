import { type JSX, View, type ViewProps } from 'nsh';
import { tvSpace } from '../../../ui/src/tv';

export type ContentColumnProps = {
  testID?: string;
  children?: JSX.Element;
  top?: number;
  bottom?: number;
  onLayout?: ViewProps['onLayout'];
};

/** TV owns the shell inset; the content column only supplies its lane spacing. */
export function TvContentColumn(props: ContentColumnProps) {
  return (
    <View
      testID={props.testID}
      onLayout={props.onLayout}
      class='w-full'
      style={{ paddingBottom: props.bottom ?? tvSpace('section'), gap: tvSpace('section') }}
    >
      {props.children}
    </View>
  );
}
