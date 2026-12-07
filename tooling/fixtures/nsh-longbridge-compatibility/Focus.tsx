import { mount, signal, Text, View } from 'nsh';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
  Button,
  DropdownMenu,
  DropdownMenuItem,
} from 'nsh-longbridge';

function App() {
  const shown = signal(false);
  const cancelled = signal(false);
  return (
    <View>
      <Button testID="open-alert" onPress={() => shown.set(true)}>
        Open alert
      </Button>
      <AlertDialog
        open={shown()}
        onOpenChange={({ open }) => {
          shown.set(open);
          if (!open) cancelled.set(true);
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>Remove this record?</AlertDialogTitle>
          <AlertDialogFooter>
            <AlertDialogCancel testID="cancel">Cancel</AlertDialogCancel>
            <AlertDialogAction>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <DropdownMenu trigger={<Button testID="open-menu">Open menu</Button>}>
        <DropdownMenuItem testID="menu-item">Details</DropdownMenuItem>
      </DropdownMenu>
      <Text>{cancelled() ? 'Cancelled' : 'Unchanged'}</Text>
    </View>
  );
}
mount(App);
