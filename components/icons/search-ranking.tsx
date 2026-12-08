import { Icon, type IconProps } from "./icon";

/** IconMCP "search-ranking". */
export function SearchRankingIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <line x1="2.25" y1="3.5" x2="13.75" y2="3.5" />
        <line x1="2.25" y1="7.25" x2="7.5" y2="7.25" />
        <line x1="2.25" y1="11" x2="6" y2="11" />
        <circle cx="11" cy="10.25" r="2.25" />
        <line x1="12.6" y1="11.85" x2="14" y2="13.25" />
      </g>
    </Icon>
  );
}
