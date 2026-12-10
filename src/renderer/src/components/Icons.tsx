import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

const baseProps = {
  width: 16,
  height: 16,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.4,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const
}

export function PlusIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M8 3.5v9M3.5 8h9" />
    </svg>
  )
}

export function PaperclipIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="m10.2 5.1-5.4 5.4a1.5 1.5 0 0 0 2.1 2.1l6-6a2.8 2.8 0 0 0-4-4l-6 6a4 4 0 0 0 5.7 5.7l5.4-5.4" />
    </svg>
  )
}

export function DocumentIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M4 1.5h5.5L12.5 4.5v10h-8.5z" />
      <path d="M9.5 1.5v3h3M6.2 8h4.1M6.2 10.7h4.1" />
    </svg>
  )
}

export function GitCommitIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="8" cy="8" r="2.6" />
      <path d="M1.75 8h3.65M10.6 8h3.65" />
    </svg>
  )
}

export function GitPushIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M8 12.5V4M4.5 7.5 8 4l3.5 3.5M3.5 1.75h9" />
    </svg>
  )
}

/** An arrow down to a baseline: parking a thread at the bottom of the inbox. */
export function SuspendIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M8 2.5V10M4.75 6.75 8 10l3.25-3.25M3 13.5h10" />
    </svg>
  )
}

/** An arrow up from a baseline: lifting a suspended thread back into the inbox. */
export function UnsuspendIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M8 10V2.5M4.75 5.75 8 2.5l3.25 3.25M3 13.5h10" />
    </svg>
  )
}

/** "Zzz": a snoozed or awakened thread. */
export function SnoozeIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M2 8.25h5l-5 5.25h5M9.25 2.5h4.25l-4.25 4.5h4.25" />
    </svg>
  )
}

/** An eye: Copilot is watching background work and resumes when it finishes. */
export function EyeIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8z" />
      <circle cx="8" cy="8" r="2" />
    </svg>
  )
}

export function FolderIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M2.5 4.5a1 1 0 0 1 1-1H6l1.5 1.5h5a1 1 0 0 1 1 1V11.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-7Z" />
    </svg>
  )
}

export function FolderPlusIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M2.5 4.5a1 1 0 0 1 1-1H6l1.5 1.5h5a1 1 0 0 1 1 1V11.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-7Z" />
      <path d="M8 6.75v4M6 8.75h4" />
    </svg>
  )
}

export function CodeIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M5.25 5 2.75 8l2.5 3M10.75 5 13.25 8l-2.5 3M8.8 4 7.2 12" />
    </svg>
  )
}

export function VisualStudioIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <rect x="2.75" y="3.25" width="10.5" height="9.5" rx="1.2" />
      <path d="M6 3.25v9.5M6.2 6.1h7" />
    </svg>
  )
}

export function ChevronRightIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="m6 4 4 4-4 4" />
    </svg>
  )
}

export function ArrowRightIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M3 8h8" />
      <path d="m8 4 4 4-4 4" />
    </svg>
  )
}

export function ArrowLeftIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M13 8H5" />
      <path d="m8 4-4 4 4 4" />
    </svg>
  )
}

export function ExternalLinkIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M9.5 2.5h4v4M13.5 2.5 8 8M12 9.5v3a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3" />
    </svg>
  )
}

export function GitHubIssueIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="8" cy="8" r="5.75" />
      <circle cx="8" cy="8" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function GitPullRequestIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="4.5" cy="3.75" r="1.5" />
      <circle cx="4.5" cy="12.25" r="1.5" />
      <circle cx="11.5" cy="12.25" r="1.5" />
      <path d="M4.5 5.25v5.5M11.5 10.75V6a1.75 1.75 0 0 0-1.75-1.75H7.5M8.75 3 7.5 4.25 8.75 5.5" />
    </svg>
  )
}

/** An Azure DevOps work item: a card with a colored edge, as on Azure Boards. */
export function WorkItemIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <rect x="2.5" y="3" width="11" height="10" rx="1.5" />
      <path d="M2.5 4.5v7" strokeWidth={2.4} strokeLinecap="butt" />
      <path d="M6.5 6.5h4.5M6.5 9.5h3" />
    </svg>
  )
}

export function InspectIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M13 7V3.5a1 1 0 0 0-1-1H3.5a1 1 0 0 0-1 1V12a1 1 0 0 0 1 1H7" />
      <path d="m9 9 5.5 2-2.3 1.2L11 14.5 9 9Z" fill="currentColor" />
    </svg>
  )
}

export function ChevronDownIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="m4 6 4 4 4-4" />
    </svg>
  )
}

export function GearIcon(props: IconProps): React.JSX.Element {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

export function PerformanceIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M2 12.5h12M2.5 9.5l3-2.5 2 1.5 2.5-4 3.5 1.5" />
      <circle cx="10" cy="4.5" r=".8" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function PlayIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M5 3.5v9l7.5-4.5L5 3.5Z" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function StopIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function RefreshIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M13.5 4v3h-3" />
      <path d="M2.5 12V9h3" />
      <path d="M3.4 7a5 5 0 0 1 8.7-1.5L13.5 7M12.6 9a5 5 0 0 1-8.7 1.5L2.5 9" />
    </svg>
  )
}

export function CloseIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="m4 4 8 8M12 4l-8 8" />
    </svg>
  )
}

export function SearchIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="7" cy="7" r="4.25" />
      <path d="m10.2 10.2 3.3 3.3" />
    </svg>
  )
}

export function CopyIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
      <path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5" />
    </svg>
  )
}

export function WrapTextIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M2.5 3.5h11M2.5 7.5h9a2 2 0 0 1 0 4H8.5M2.5 11.5h3.25" />
      <path d="m10.25 9.75-1.75 1.75 1.75 1.75" />
    </svg>
  )
}

export function CheckIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="m3.5 8 3 3 6-6" />
    </svg>
  )
}

export function AutoSettleIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9" />
      <path d="M13.5 3v2.5H11" />
      <path d="m5.75 8.1 1.65 1.65 3.1-3.3" />
    </svg>
  )
}

export function QuestionIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M5.75 5.75a2.25 2.25 0 1 1 3.4 1.93c-.68.4-1.15.94-1.15 1.72v.35" />
      <path d="M8 12.25v.01" />
    </svg>
  )
}

export function TrashIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M3 4.5h10M6.5 4.5V3.2a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v1.3M4.5 4.5l.6 8.2a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.2" />
    </svg>
  )
}

export function StarIcon({
  filled,
  ...props
}: IconProps & { filled?: boolean }): React.JSX.Element {
  return (
    <svg {...baseProps} fill={filled ? 'currentColor' : 'none'} {...props}>
      <path d="m8 2.2 1.75 3.6 3.95.55-2.87 2.77.7 3.93L8 11.18l-3.53 1.87.7-3.93L2.3 6.35l3.95-.55Z" />
    </svg>
  )
}

export function PinIcon({ filled, ...props }: IconProps & { filled?: boolean }): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path
        d="M6 2.5h4M6.75 2.5v3.6L4.5 9h7L9.25 6.1V2.5"
        fill={filled ? 'currentColor' : 'none'}
      />
      <path d="M8 9v4.5" />
    </svg>
  )
}

/** A counter-clockwise clock: going back to an earlier point. */
export function RewindIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M3.3 6A5 5 0 1 1 3 8" />
      <path d="M3 3v3h3" />
      <path d="M8 5.5V8l1.8 1.2" />
    </svg>
  )
}

export function ForkIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="4" cy="3.5" r="1.3" />
      <circle cx="12" cy="3.5" r="1.3" />
      <circle cx="8" cy="12.5" r="1.3" />
      <path d="M4 4.8v.7a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2v-.7M8 7.5v3.7" />
    </svg>
  )
}

/** A conversation with a panel open at its side. */
export function AsideIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <rect x="2" y="3" width="12" height="10" rx="1.6" />
      <path d="M9.5 3v10M11.2 6h1M11.2 8h1" />
    </svg>
  )
}

export function BranchIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="4" cy="3.5" r="1.3" />
      <circle cx="4" cy="12.5" r="1.3" />
      <circle cx="12" cy="6" r="1.3" />
      <path d="M4 4.8v6.4M4 8.5h4a4 4 0 0 0 4-4v-.7" />
    </svg>
  )
}

export function WorktreeIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M8 2.7a2.4 2.4 0 0 0-2.4 2.4v.3a2.2 2.2 0 0 0-1.7 2.1c0 1.2 1 2.2 2.2 2.2h3.8c1.2 0 2.2-1 2.2-2.2 0-1-.7-1.9-1.7-2.1v-.3A2.4 2.4 0 0 0 8 2.7Z" />
      <path d="M8 9.7v3.1M6.5 12.8h3" />
    </svg>
  )
}

export function ThreadIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M3 4.5h10M3 8h7M3 11.5h5" />
    </svg>
  )
}

export function SparkIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M8 2.5 9.2 6.4 13 7.6l-3.8 1.2L8 12.7 6.8 8.8 3 7.6l3.8-1.2L8 2.5Z" />
    </svg>
  )
}

export function LogoMark(props: IconProps): React.JSX.Element {
  return (
    <svg
      width={20}
      height={20}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M3.5 6.5 10 3l6.5 3.5L10 10 3.5 6.5Z" />
      <path d="M3.5 10 10 13.5 16.5 10" opacity="0.55" />
      <path d="M3.5 13.5 10 17l6.5-3.5" opacity="0.3" />
    </svg>
  )
}

export function PencilIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="m10.5 2.5 3 3M3 10l8-8a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2l-8 8-4 1 1-4Z" />
    </svg>
  )
}

export function TasksIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="m2 3.5 1 1 2-2M7 3.5h7M2 8l1 1 2-2M7 8h7M2 12.5l1 1 2-2M7 12.5h7" />
    </svg>
  )
}

export function GripIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} fill="currentColor" stroke="none" {...props}>
      <circle cx="6" cy="3.5" r="1.1" />
      <circle cx="10" cy="3.5" r="1.1" />
      <circle cx="6" cy="8" r="1.1" />
      <circle cx="10" cy="8" r="1.1" />
      <circle cx="6" cy="12.5" r="1.1" />
      <circle cx="10" cy="12.5" r="1.1" />
    </svg>
  )
}

export function AgentIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <rect x="3" y="5" width="10" height="8" rx="2" />
      <path d="M8 5V2.8M6.2 8.6v1M9.8 8.6v1M1.5 8.5v2M14.5 8.5v2" />
      <circle cx="8" cy="2.3" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function AlertIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="8" cy="8" r="6.2" />
      <path d="M8 4.8v3.8" />
      <circle cx="8" cy="11.2" r="0.4" fill="currentColor" />
    </svg>
  )
}

export function UndoIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M5.5 3 2.5 6l3 3" />
      <path d="M2.5 6h6.75a4 4 0 0 1 0 8H7" />
    </svg>
  )
}

export function MoreIcon(props: IconProps): React.JSX.Element {
  return (
    <svg {...baseProps} fill="currentColor" stroke="none" {...props}>
      <circle cx="3.5" cy="8" r="1.2" />
      <circle cx="8" cy="8" r="1.2" />
      <circle cx="12.5" cy="8" r="1.2" />
    </svg>
  )
}
