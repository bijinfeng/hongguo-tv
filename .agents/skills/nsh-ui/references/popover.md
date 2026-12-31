<!-- Generated from docs/components/popover.md by `NSH_UI_WRITE=1 cargo test --test skill`: edit that file, not this one. -->

# Popover

## Usage

- A small form or a few settings next to a button (dimensions, a filter, a share panel), a date picker's calendar
  of the app's own, a "more about this" panel that must work on touch screens.
- Search terms: popover, popup panel, flyout, dropdown panel.

## When not to use

| Need | Use instead |
|---|---|
| A hint on hover, no interaction | `Tooltip` |
| A list of actions or options | `DropdownMenu`, `Select`: their keys, typeahead and roles |
| Something that must be answered before going on | `Dialog`, `AlertDialog` |
| A preview shown while the pointer rests on a link | [`HoverCard`](hover-card.md) |

## API

### Components

| Component | TSX | Rust | Description |
|---|---|---|---|
| `Popover` | `<Popover>` | `popover()` | The root: trigger, popup, state; children are the content |
| `PopoverHeader` | `<PopoverHeader>` | `popover_header()` | A column for a title and a description |
| `PopoverTitle` | `<PopoverTitle>` | `popover_title()` | The panel's title (`font-medium`) |
| `PopoverDescription` | `<PopoverDescription>` | `popover_description()` | Muted text under the title |

`nsh/base` exports a `Popover` too (`nsh_base::popover()`); an app using both renames one.

### `Popover` props

| TSX | Rust | Type | Default | Description |
|---|---|---|---|---|
| `trigger` | `trigger` | element (slot) | — | What opens it, and what it is placed against without an `anchor` |
| `anchor` | `anchor` | `ViewRef \| null` / `Option<ElementTarget>` | — | An element elsewhere to place it against, in place of the trigger ("Another anchor"). `nsh/base`'s |
| `open` | `open` | `boolean?` | uncontrolled | Controlled open state |
| `defaultOpen` | `default_open` | `boolean` | `false` | Open at first, while `open` is not set |
| `placement` | `placement` | `"top"` \| `"bottom"` \| `"left"` \| `"right"` (`Placement`) | `"bottom"` | The side of the trigger (the side); flipped when only the other side has room |
| `align` | `align` | `"start"` \| `"center"` \| `"end"` (`Align`) | `"center"` | Alignment along that side; start / end follow the layout direction |
| `closeOnEscape` | `close_on_escape` | `boolean` | `true` | Escape and back close it; `onCancel` hears them either way |
| `closeOnPressOutside` | `close_on_press_outside` | `boolean` | `true` | A press outside closes it; `onCancel` hears it either way |
| `class` / `style` | `class` / `style` | | | The panel (the popup's box), merged after its own look (see "Implementation") |
| `children` | `.child(..)` | string, elements | — | The content, made on each opening. A string shows as the same words in a `Text` do (conventions.md, "Strings in a container") |

`offset` and `margin` are not props: they are the `popover-offset` (4) and `popover-margin`
(4) tokens, the same across an app (as `Tooltip`'s). `popupStartingClass` / `popupEndingClass` are not exposed: the
motion is the library's look (`popover-animate: 0` turns it off).

### Another anchor

`anchor` is for a popover that lines up with something other than what opens it: a button inside a field whose panel
goes along the whole field, or no `trigger` at all, the app setting `open` and choosing the element. It says where the
popup goes, and nothing else:

- `placement`, `align`, `onPosition` and the motion are then about the anchor.
- The trigger still opens and closes it, is the one announced as expanded, and takes the focus back.
- A press on the anchor is a press outside: it closes the popover unless `closeOnPressOutside` is `false`.
- Without a `trigger` no element takes the focus back as it closes: an app whose popover takes the focus gives it to an
  element in `onCloseAutoFocus`.

The anchor is in the same root view (the window, or the dialog the popover is in) and stays mounted while the popover
is open; while the ref names nothing yet, the popover is placed against its trigger. In TSX a ref is a `ViewRef`, or
for a component with methods its `node` (`anchor={input()?.node}`). In Rust, render the anchor before a popover that is
open at first.

### Events

All are `nsh/base`'s, passed on: `onOpenChange({ open, reason })` (`"triggerPress"`, `"pressOutside"`, `"cancel"`),
`onOpen`, `onClose`, `onCancel`, `onPosition({ placement, bounds, available })`. Rust: `PopoverEvent` with
`OpenChange(bool, OpenChangeReason)`, `Open`, `Close`, `Cancel`, `Position(Placement, Bounds<Points>,
Size<Points>)`. And the library's `onCloseAutoFocus` (`CloseAutoFocus`, no payload): the keyboard focus in the
popover goes back as it closes (Escape or back, a choice in it, the app closing it; not a press outside), to the
trigger unless a ref's `focus()` here moves it elsewhere; desktops only, where `nsh/base` gives the focus back. The
rules are [DropdownMenu](dropdown-menu.md)'s "Where the focus goes as it closes". Each request is reported once,
before the state changes (a library `Button` trigger's press too, and a second request before a controlling app
answers is not reported again), as `Dialog`'s.

### Parts

`PopoverHeader`, `PopoverTitle` and `PopoverDescription` take `children`, `class` and `style`; string children are
wrapped in a text that takes their styles. The popup is styled by `Popover`'s `class` / `style`.

## Examples

TSX:

```tsx
import { signal, View, type ViewRef } from "nsh";
import {
  Button,
  Input,
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  type InputRef,
  Label,
  Popover,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
} from "nsh-ui";

const width = signal<InputRef>(); // read by the Label above it: kept in a signal
const open = signal(false);

<Popover trigger={<Button variant="outline">Open popover</Button>}>
  <View class="gap-4">
    <PopoverHeader>
      <PopoverTitle>Dimensions</PopoverTitle>
      <PopoverDescription>Set the dimensions for the layer.</PopoverDescription>
    </PopoverHeader>
    <View class="flex-row items-center gap-4">
      <Label htmlFor={width()}>Width</Label>
      <Input ref={width} size="sm" value="100%" />
    </View>
  </View>
</Popover>

// Above the trigger, aligned to its start, controlled.
<Popover
  placement="top"
  align="start"
  open={open()}
  onOpenChange={({ open: next }) => open.set(next)}
  trigger={<Button variant="ghost" iconOnly icon="plus" accessibilityLabel="Add" />}
>
  …
</Popover>

// Opened by the button in a field, along the whole field.
const field = signal<ViewRef | null>(null);

<View ref={(r: ViewRef) => field.set(r)}>
  <InputGroup>
    <Input placeholder="Search issues" accessibilityLabel="Search issues" />
    <InputGroupAddon align="inlineEnd">
      <Popover
        anchor={field()}
        align="start"
        trigger={<InputGroupButton iconOnly icon="chevron-down" accessibilityLabel="Search options" />}
      >
        …
      </Popover>
    </InputGroupAddon>
  </InputGroup>
</View>
```

Rust:

```rust
use nsh_core::{overlay::Placement, prelude::*};
use nsh_ui::{ButtonVariant, button, popover, popover_description, popover_header, popover_title};

popover()
    .placement(Placement::Bottom)
    .trigger(button().variant(ButtonVariant::Outline).child("Open popover"))
    .child(
        popover_header()
            .child(popover_title().child("Dimensions"))
            .child(popover_description().child("Set the dimensions for the layer.")),
    )
```

## Tokens

What a theme file or a `ThemeScope` can set for it (types, derived defaults and values in the full spec; how tokens work in [Theming](theming.md)): `popover-border`, `popover-radius`, `popover-shadow`, `popover-offset`, `popover-margin`, `popover-animate`, `popover-width`, `popover-padding`, `popover-header-gap`, `popover-description-foreground`.

## Full spec

[docs/components/popover.md](https://github.com/native-shell/nsh-ui/blob/main/docs/components/popover.md) also has how it is built on `nsh/base`, its variants, sizes, states, accessibility, tokens, NSH gaps and design decisions.
