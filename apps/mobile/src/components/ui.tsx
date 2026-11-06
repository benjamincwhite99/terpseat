import { useState, type ReactNode } from 'react';
import { LayoutAnimation, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { colors, radius } from '../lib/theme';

/**
 * iOS Settings building blocks (grouped cards, rows, expandable rows, switches),
 * matching the web app's components/ui.tsx.
 */
export function Group({ title, footer, children }: { title?: string; footer?: ReactNode; children: ReactNode }) {
  const rows = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean);
  return (
    <View style={{ marginTop: 24 }}>
      {title && <Text style={styles.groupTitle}>{title}</Text>}
      <View style={styles.group}>
        {rows.map((child, i) => (
          <View key={i}>
            {i > 0 && <View style={styles.divider} />}
            {child}
          </View>
        ))}
      </View>
      {footer && <Text style={styles.footer}>{footer}</Text>}
    </View>
  );
}

/** Colored rounded square with a glyph, like iOS Settings. */
export function IconTile({ color, glyph }: { color: string; glyph: string }) {
  return (
    <View style={[styles.tile, { backgroundColor: color }]}>
      <Text style={styles.tileGlyph}>{glyph}</Text>
    </View>
  );
}

export function Row({
  icon,
  label,
  detail,
  right,
  onPress,
  chevron,
  destructive,
  disabled,
  tint,
}: {
  icon?: ReactNode;
  label: string;
  detail?: string | number;
  right?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  tint?: string;
}) {
  const body = (
    <>
      {icon}
      <Text
        numberOfLines={1}
        style={[styles.label, destructive && { color: colors.terp }, tint ? { color: tint } : null, disabled && { opacity: 0.5 }]}
      >
        {label}
      </Text>
      {detail !== undefined && detail !== '' && (
        <Text numberOfLines={1} style={styles.detail}>
          {detail}
        </Text>
      )}
      {right}
      {chevron && <Text style={styles.chevron}>›</Text>}
    </>
  );
  if (!onPress) return <View style={styles.row}>{body}</View>;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: 'rgba(255,255,255,0.04)' }]}
    >
      {body}
    </Pressable>
  );
}

/** A row that opens to show more rows (switches) underneath. */
export function Disclosure({
  icon,
  label,
  summary,
  children,
}: {
  icon?: ReactNode;
  label: string;
  summary?: string | number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable
        onPress={() => {
          Haptics.selectionAsync();
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          setOpen((o) => !o);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: 'rgba(255,255,255,0.04)' }]}
      >
        {icon}
        <Text style={styles.label}>{label}</Text>
        {summary !== undefined && summary !== '' && (
          <Text numberOfLines={1} style={styles.detail}>
            {summary}
          </Text>
        )}
        <Text style={[styles.chevron, open && { transform: [{ rotate: '90deg' }] }]}>›</Text>
      </Pressable>
      {open && <View style={styles.nested}>{children}</View>}
    </View>
  );
}

export function SwitchRow({
  label,
  on,
  onChange,
  disabled,
}: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={[styles.row, styles.indented]}>
      <Text style={[styles.label, disabled && { opacity: 0.5 }]}>{label}</Text>
      <Switch
        value={on}
        onValueChange={(v) => {
          Haptics.selectionAsync();
          onChange(v);
        }}
        disabled={disabled}
        trackColor={{ true: colors.terp }}
        accessibilityLabel={label}
      />
    </View>
  );
}

/** Small explanatory text inside a Disclosure, lined up with its rows. */
export function Note({ children }: { children: ReactNode }) {
  return <Text style={[styles.note, styles.indented]}>{children}</Text>;
}

const TILE = 30;
const INDENT = 16 + TILE + 12;

const styles = StyleSheet.create({
  groupTitle: {
    color: colors.mute,
    fontSize: 13,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 6,
    marginLeft: 16,
  },
  group: { backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden' },
  footer: { color: colors.mute, fontSize: 12, lineHeight: 17, marginTop: 6, marginHorizontal: 16 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 48, paddingVertical: 8 },
  indented: { paddingLeft: INDENT },
  nested: { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth },
  label: { flex: 1, color: colors.text, fontSize: 16 },
  detail: { color: colors.mute, fontSize: 15, maxWidth: '45%' },
  chevron: { color: colors.mute, fontSize: 22, fontWeight: '500', marginTop: -2 },
  tile: { width: TILE, height: TILE, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  tileGlyph: { color: colors.white, fontSize: 16 },
  note: { color: colors.mute, fontSize: 12, paddingRight: 16, paddingVertical: 8 },
});
