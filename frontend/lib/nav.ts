import {
  LayoutDashboard, Upload, Play, Sparkles, Scissors, ScanLine, Zap, Film,
  Type, Crop, Image as ImageIcon, Layers, FolderKanban, Library, Clapperboard,
  FolderOpen, History, HardDrive, BarChart3, Settings, Music, Headphones,
  Smartphone, ListChecks, Info, Gamepad2, MessageSquareText, KeyRound, Video as VideoIcon, type LucideIcon,
} from "lucide-react";

export type NavItem = { label: string; href: string; icon: LucideIcon };
export type NavSection = { section: string; items: NavItem[] };

export const NAV: NavSection[] = [
  {
    section: "WORKSPACE",
    items: [
      { label: "Dashboard", href: "/", icon: LayoutDashboard },
      { label: "Upload Videos", href: "/upload", icon: Upload },
      { label: "YouTube Import", href: "/youtube-import", icon: Play },
      { label: "AI Auto Clipper", href: "/auto-clipper", icon: Sparkles },
      { label: "Scene Detection", href: "/scene-detection", icon: ScanLine },
      { label: "Scene Editor", href: "/scene-editor", icon: ScanLine },
      { label: "Video Studio", href: "/video-studio", icon: VideoIcon },
      { label: "Split-Screen Studio", href: "/split-screen", icon: Layers },
      { label: "AI Highlights", href: "/ai-highlights", icon: Zap },
      { label: "Gaming Highlights", href: "/gaming-highlights", icon: Gamepad2 },
      { label: "Reels & Shorts Studio", href: "/reels", icon: Smartphone },
      { label: "One-Click Reel", href: "/one-click-reel", icon: Smartphone },
      { label: "Captions Studio", href: "/captions-studio", icon: Type },
      { label: "Social Text", href: "/social-text", icon: MessageSquareText },
      { label: "Custom Music Studio", href: "/audio-studio", icon: Headphones },
      { label: "Manual Video Clipper", href: "/manual-clipper", icon: Scissors },
      { label: "Video Editor", href: "/editor", icon: Film },
      { label: "Timeline Editor", href: "/timeline-editor", icon: Film },
      { label: "AI Reframing", href: "/reframing", icon: Crop },
      { label: "Thumbnail Studio", href: "/thumbnails", icon: ImageIcon },
      { label: "Batch Processing", href: "/batch", icon: Layers },
      { label: "Processing Queue", href: "/queue", icon: ListChecks },
    ],
  },
  {
    section: "LIBRARY",
    items: [
      { label: "My Projects", href: "/projects", icon: FolderKanban },
      { label: "Video Library", href: "/library", icon: Library },
      { label: "Generated Clips", href: "/clips", icon: Clapperboard },
      { label: "Clips Gallery", href: "/clips-gallery", icon: VideoIcon },
      { label: "Reels Library", href: "/reels-library", icon: Smartphone },
      { label: "Collections", href: "/collections", icon: FolderOpen },
      { label: "Music Library", href: "/music", icon: Music },
      { label: "History", href: "/history", icon: History },
      { label: "Storage Manager", href: "/storage", icon: HardDrive },
      { label: "Analytics", href: "/analytics", icon: BarChart3 },
      { label: "Settings", href: "/settings", icon: Settings },
      { label: "Gemini API Key", href: "/gemini-key", icon: KeyRound },
      { label: "Performance", href: "/performance", icon: Zap },
      { label: "About CLIPFORGE AI", href: "/about", icon: Info },
    ],
  },
];

