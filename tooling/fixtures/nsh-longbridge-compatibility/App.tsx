import { mount, signal, Text, View } from 'nsh';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  type SelectValue,
} from 'nsh-longbridge';
function App() {
  const query = signal('');
  const target = signal<SelectValue>('desktop');
  return (
    <View class="flex-1 items-center justify-center gap-4 bg-background p-8">
      <Input
        accessibilityLabel="Search"
        value={query()}
        onChange={({ value }) => query.set(value)}
      />
      <Select
        accessibilityLabel="Target"
        items={[
          { value: 'desktop', title: 'Desktop' },
          { value: 'tv', title: 'TV' },
        ]}
        value={target()}
        onChange={({ value }) => target.set(value)}
      />
      <Dialog
        trigger={
          <Button variant="outline">
            <Text>Open dialog</Text>
          </Button>
        }
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              <Text>Compatibility check</Text>
            </DialogTitle>
          </DialogHeader>
          <DialogClose>
            <Text>Close</Text>
          </DialogClose>
        </DialogContent>
      </Dialog>
    </View>
  );
}
mount(App);
