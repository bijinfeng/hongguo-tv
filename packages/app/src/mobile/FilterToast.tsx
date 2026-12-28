import { View } from 'nsh';
import { MOBILE_PILL, MobileGlass, MobileText } from '../../../ui/src/mobile';
import { isLandscapePhone } from './layout';

/** Bottom-of-screen applied-filter confirmation shared by Discover, Rankings and Calendar. */
export function MobileFilterToast(props: { message: string; testID?: string }) {
  return (
    <View
      testID={props.testID}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: isLandscapePhone() ? 22 : 96,
        alignItems: 'center',
        zIndex: 80,
        pointerEvents: 'none',
      }}
    >
      <MobileGlass radius={MOBILE_PILL} style={{ paddingHorizontal: 16, paddingVertical: 10 }}>
        <MobileText role='meta' weight='semibold'>{props.message}</MobileText>
      </MobileGlass>
    </View>
  );
}
