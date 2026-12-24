import Svg, { Path } from 'react-native-svg';

const iconPaths = {
  Active: 'M13 2L4 14H11L10 22L20 9H13Z',
  Pause: 'M8 5V19 M16 5V19',
  Clock: 'M12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3 M12 7V12L15 14',
  Check: 'M5 12L10 17L19 7',
  Star: 'M12 3L14.8 8.7L21 9.6L16.5 14L17.6 20.2L12 17.3L6.4 20.2L7.5 14L3 9.6L9.2 8.7Z',
  Home: 'M3 10L12 3L21 10 M5 9V21H10V15H14V21H19V9',
  Schedule:
    'M8 3V7 M16 3V7 M3 10H21 M5 5H19Q21 5 21 7V19Q21 21 19 21H5Q3 21 3 19V7Q3 5 5 5',
  Earnings:
    'M20 7V5H5Q3 5 3 7V18Q3 20 5 20H21V9H5Q3 9 3 7 M21 12H16V17H21 M17 14.5H18',
  Portfolio: 'M4 4H20V20H4Z M4 15L9 10L14 15L17 12L20 15 M8 7H8.1',
  Profile:
    'M12 12A4 4 0 1 0 12 4A4 4 0 1 0 12 12 M4 21V19Q4 15 8 15H16Q20 15 20 19V21',
    Notifications:
  'M18 8A6 6 0 0 0 6 8C6 15 3 15 3 17H21C21 15 18 15 18 8 M10 21H14',
  // Icons added for the Owner side.
  Team: 'M9 11A4 4 0 1 0 9 3A4 4 0 1 0 9 11 M2 21V19Q2 15 6 15H12Q16 15 16 19V21 M16 3.1A4 4 0 0 1 16 10.9 M22 21V19Q22 15.5 19 15.1',
  Clients: 'M12 20C12 20 3 14.5 3 8.5A4.5 4.5 0 0 1 12 6A4.5 4.5 0 0 1 21 8.5C21 14.5 12 20 12 20Z',
  Plus: 'M12 5V19 M5 12H19',
  ArrowRight: 'M5 12H19 M13 6L19 12L13 18',
  Close: 'M6 6L18 18 M18 6L6 18',
};

// Share icon shapes across staff screens and navigation.
export default function AppIcon({ name, size = 24, color = '#747483' }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d={iconPaths[name]} />
    </Svg>
  );
}
