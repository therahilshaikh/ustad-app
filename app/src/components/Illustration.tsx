import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from '../theme';

export type IllustrationName = 'welcome' | 'waiting' | 'empty' | 'success';

type Props = { name: IllustrationName; size?: number; color?: string };

/** Small flat illustrations drawn on a 120x120 canvas. */
export function Illustration({ name, size = 140, color = colors.primary }: Props) {
  const soft = color + '22';
  const mid = color + '66';
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Circle cx={60} cy={60} r={56} fill={soft} />
      {name === 'welcome' && (
        <>
          {/* bakery storefront */}
          <Rect x={28} y={50} width={64} height={42} rx={4} fill="#FFFFFF" />
          <Path d="M22 50 L30 32 H90 L98 50 Z" fill={color} />
          <Path d="M22 50 h19 v4 a9.5 4 0 0 1 -19 0 Z M60 50 h19 v4 a9.5 4 0 0 1 -19 0 Z" fill={mid} />
          <Rect x={52} y={66} width={16} height={26} rx={2} fill={color} />
          <Rect x={34} y={60} width={12} height={12} rx={2} fill={mid} />
          <Rect x={74} y={60} width={12} height={12} rx={2} fill={mid} />
        </>
      )}
      {name === 'waiting' && (
        <>
          {/* hourglass */}
          <Rect x={36} y={24} width={48} height={8} rx={4} fill={color} />
          <Rect x={36} y={88} width={48} height={8} rx={4} fill={color} />
          <Path d="M42 32 H78 C78 50 64 54 64 60 C64 66 78 70 78 88 H42 C42 70 56 66 56 60 C56 54 42 50 42 32 Z" fill="#FFFFFF" />
          <Path d="M48 40 H72 C70 48 62 52 60 56 C58 52 50 48 48 40 Z" fill={mid} />
          <Path d="M46 86 C48 76 56 72 60 70 C64 72 72 76 74 86 Z" fill={color} />
        </>
      )}
      {name === 'empty' && (
        <>
          {/* empty tray / box */}
          <Path d="M26 56 L40 38 H80 L94 56 Z" fill={mid} />
          <Rect x={26} y={56} width={68} height={34} rx={4} fill="#FFFFFF" />
          <Path d="M26 56 H46 a14 8 0 0 0 28 0 H94" stroke={color} strokeWidth={4} fill="none" strokeLinecap="round" />
          <Circle cx={60} cy={76} r={3} fill={color} />
        </>
      )}
      {name === 'success' && (
        <>
          {/* check badge */}
          <Circle cx={60} cy={60} r={34} fill={color} />
          <Path d="M44 61 L55 72 L77 49" stroke="#FFFFFF" strokeWidth={8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <Circle cx={24} cy={34} r={4} fill={mid} />
          <Circle cx={98} cy={30} r={3} fill={mid} />
          <Circle cx={96} cy={92} r={4} fill={mid} />
        </>
      )}
    </Svg>
  );
}
