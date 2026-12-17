declare module "react-native" {
  import type { ComponentType, ReactNode } from "react";

  type Style = Record<string, unknown>;

  export const View: ComponentType<{ style?: Style; children?: ReactNode }>;
  export const Text: ComponentType<{ style?: Style; children?: ReactNode; numberOfLines?: number }>;
  export const Image: ComponentType<{ source: { uri: string }; style?: Style; accessibilityLabel?: string }>;
  export const Pressable: ComponentType<{
    onPress?: () => void;
    style?: Style;
    children?: ReactNode;
    accessibilityRole?: string;
  }>;
  export const Linking: { openURL(url: string): Promise<void> };
}
