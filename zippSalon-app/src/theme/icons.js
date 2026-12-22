// Phosphor icons are imported one by one so the app bundles only what it uses.
import { Crown } from "phosphor-react-native/src/icons/Crown";
import { Sparkle } from "phosphor-react-native/src/icons/Sparkle";
import { Scissors } from "phosphor-react-native/src/icons/Scissors";
import { MapPin } from "phosphor-react-native/src/icons/MapPin";
import { Clock } from "phosphor-react-native/src/icons/Clock";
import { User } from "phosphor-react-native/src/icons/User";
import { ChatCircleDots } from "phosphor-react-native/src/icons/ChatCircleDots";
import { Tag } from "phosphor-react-native/src/icons/Tag";
import { Warning } from "phosphor-react-native/src/icons/Warning";
import { Check } from "phosphor-react-native/src/icons/Check";
import { X } from "phosphor-react-native/src/icons/X";
import { Heart } from "phosphor-react-native/src/icons/Heart";
import { SealCheck } from "phosphor-react-native/src/icons/SealCheck";
import { CalendarBlank } from "phosphor-react-native/src/icons/CalendarBlank";
import { PlayCircle } from "phosphor-react-native/src/icons/PlayCircle";
import { PencilSimple } from "phosphor-react-native/src/icons/PencilSimple";
import { Wallet } from "phosphor-react-native/src/icons/Wallet";
import { Gift } from "phosphor-react-native/src/icons/Gift";
import { Bell } from "phosphor-react-native/src/icons/Bell";
import { Star } from "phosphor-react-native/src/icons/Star";
import { ShieldCheck } from "phosphor-react-native/src/icons/ShieldCheck";
import { FileText } from "phosphor-react-native/src/icons/FileText";

export const ICONS = {
  // Notifications & general
  booking: { set: "ion", name: "calendar" },
  offer: { set: "ion", name: "flash" },
  wallet: { set: "ph", icon: Wallet },
  referral: { set: "ph", icon: Gift },
  salon: { set: "ion", name: "cut" },
  notification: { set: "ph", icon: Bell },

  // Actions & rating
  directions: { set: "ion", name: "navigate" },
  call: { set: "ion", name: "call" },
  star: { set: "ion", name: "star" },
  starOutline: { set: "ion", name: "star-outline" },

  // Home categories
  catHair: { set: "mci", name: "content-cut" },
  catNails: { set: "mci", name: "hand-front-right" },
  catSpa: { set: "mci", name: "spa" },
  catSkin: { set: "mci", name: "face-woman-shimmer" },
  catBridal: { set: "mci", name: "ring" },
  catMakeup: { set: "mci", name: "lipstick" },
  catMen: { set: "mci", name: "face-man" },
  catWax: { set: "mci", name: "auto-fix" },
  catDefault: { set: "ion", name: "sparkles" },

  // Replaces the old emojis. "ph" icons use the duotone style by default.
  crown: { set: "ph", icon: Crown },
  sparkle: { set: "ph", icon: Sparkle },
  scissors: { set: "ph", icon: Scissors },
  pin: { set: "ph", icon: MapPin },
  clock: { set: "ph", icon: Clock },
  user: { set: "ph", icon: User },
  chat: { set: "ph", icon: ChatCircleDots },
  tag: { set: "ph", icon: Tag },
  warning: { set: "ph", icon: Warning },
  check: { set: "ph", icon: Check },
  close: { set: "ph", icon: X },
  heart: { set: "ph", icon: Heart },
  confirmed: { set: "ph", icon: SealCheck },
  calendar: { set: "ph", icon: CalendarBlank },
  reel: { set: "ph", icon: PlayCircle },
  edit: { set: "ph", icon: PencilSimple },
  favorite: { set: "ph", icon: Star },
  privacy: { set: "ph", icon: ShieldCheck },
  terms: { set: "ph", icon: FileText },
};
