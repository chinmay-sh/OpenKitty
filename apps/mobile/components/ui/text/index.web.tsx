import React from 'react';
import type { VariantProps } from '@gluestack-ui/utils/nativewind-utils';
import { textStyle } from './styles';

// OpenKitty: accepts the React Native props screens share with native (numberOfLines,
// accessibilityRole) and maps them to CSS / ARIA instead of leaking them onto the <span>.
type ITextProps = React.ComponentProps<'span'> &
  VariantProps<typeof textStyle> & {
    numberOfLines?: number;
    accessibilityRole?: string;
    selectable?: boolean;
  };

const Text = React.forwardRef<React.ComponentRef<'span'>, ITextProps>(
  function Text(
    {
      className,
      isTruncated,
      bold,
      underline,
      strikeThrough,
      size = 'md',
      sub,
      italic,
      highlight,
      numberOfLines,
      accessibilityRole,
      // Web text is selectable already; the prop is only for native.
      selectable: _selectable,
      style,
      ...props
    }: { className?: string } & ITextProps,
    ref
  ) {
    return (
      <span
        className={textStyle({
          isTruncated: isTruncated as boolean,
          bold: bold as boolean,
          underline: underline as boolean,
          strikeThrough: strikeThrough as boolean,
          size,
          sub: sub as boolean,
          italic: italic as boolean,
          highlight: highlight as boolean,
          class: className,
        })}
        // React Native's "header" is ARIA's "heading".
        role={
          (accessibilityRole === "header" ? "heading" : accessibilityRole) as
            | React.AriaRole
            | undefined
        }
        aria-level={accessibilityRole === "header" ? 2 : undefined}
        style={
          numberOfLines
            ? {
                display: '-webkit-box',
                WebkitLineClamp: numberOfLines,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
                ...style,
              }
            : style
        }
        {...props}
        ref={ref}
      />
    );
  }
);

Text.displayName = 'Text';

export { Text };
