import { mount, View, Text, signal, type ViewRef } from 'nsh';
import { Button, DataTable, type DataTableRef } from 'nsh-longbridge';
let target: ViewRef | undefined;
let table: DataTableRef | undefined;
const pressed = signal('none');
let tableActivations = 0;
mount(() => (
  <View class="flex-1">
    <Button ref={(ref) => (target = ref)} testID="target" onPress={() => pressed.set('button')}>
      Refresh
    </Button>
    <Button
      testID="focus-table"
      onPress={() => {
        table?.select({ row: 0 });
        table?.focus();
      }}
    >
      Focus table
    </Button>
    <Button testID="focus-button" onPress={() => target?.focus()}>
      Focus button
    </Button>
    <DataTable
      ref={(ref) => (table = ref)}
      class="flex-1"
      columns={[{ key: 'title', title: 'Title' }]}
      data={[{ title: 'Story' }]}
      onRowActivate={() => pressed.set('table:' + ++tableActivations)}
    />
    <Text>{pressed()}</Text>
  </View>
));
