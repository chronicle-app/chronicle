import { __iconNode as activity } from '@tabler/icons-react/icons/IconActivity';
import { __iconNode as ai } from '@tabler/icons-react/icons/IconSparkles';
import { __iconNode as album } from '@tabler/icons-react/icons/IconDisc';
import { __iconNode as app } from '@tabler/icons-react/icons/IconAppWindow';
import { __iconNode as article } from '@tabler/icons-react/icons/IconArticle';
import { __iconNode as audio } from '@tabler/icons-react/icons/IconVolume';
import { __iconNode as bed } from '@tabler/icons-react/icons/IconBed';
import { __iconNode as book } from '@tabler/icons-react/icons/IconBook';
import { __iconNode as bookmark } from '@tabler/icons-react/icons/IconBookmark';
import { __iconNode as bot } from '@tabler/icons-react/icons/IconRobot';
import { __iconNode as briefcase } from '@tabler/icons-react/icons/IconBriefcase';
import { __iconNode as building } from '@tabler/icons-react/icons/IconBuilding';
import { __iconNode as calendar } from '@tabler/icons-react/icons/IconCalendar';
import { __iconNode as camera } from '@tabler/icons-react/icons/IconCamera';
import { __iconNode as card } from '@tabler/icons-react/icons/IconCreditCard';
import { __iconNode as cash } from '@tabler/icons-react/icons/IconCash';
import { __iconNode as channel } from '@tabler/icons-react/icons/IconHash';
import { __iconNode as check } from '@tabler/icons-react/icons/IconCircleCheck';
import { __iconNode as checkIn } from '@tabler/icons-react/icons/IconMapPinCheck';
import { __iconNode as code } from '@tabler/icons-react/icons/IconCode';
import { __iconNode as comment } from '@tabler/icons-react/icons/IconMessageCircle';
import { __iconNode as commit } from '@tabler/icons-react/icons/IconGitCommit';
import { __iconNode as cross } from '@tabler/icons-react/icons/IconCircleX';
import { __iconNode as device } from '@tabler/icons-react/icons/IconDeviceMobile';
import { __iconNode as drink } from '@tabler/icons-react/icons/IconCup';
import { __iconNode as eye } from '@tabler/icons-react/icons/IconEye';
import { __iconNode as file } from '@tabler/icons-react/icons/IconFile';
import { __iconNode as film } from '@tabler/icons-react/icons/IconMovie';
import { __iconNode as folder } from '@tabler/icons-react/icons/IconFolder';
import { __iconNode as follow } from '@tabler/icons-react/icons/IconUserPlus';
import { __iconNode as group } from '@tabler/icons-react/icons/IconUsersGroup';
import { __iconNode as headphones } from '@tabler/icons-react/icons/IconHeadphones';
import { __iconNode as heart } from '@tabler/icons-react/icons/IconHeart';
import { __iconNode as heartOff } from '@tabler/icons-react/icons/IconHeartOff';
import { __iconNode as highlight } from '@tabler/icons-react/icons/IconHighlight';
import { __iconNode as hourglass } from '@tabler/icons-react/icons/IconHourglass';
import { __iconNode as join } from '@tabler/icons-react/icons/IconLogin';
import { __iconNode as leave } from '@tabler/icons-react/icons/IconLogout';
import { __iconNode as link } from '@tabler/icons-react/icons/IconHeartHandshake';
import { __iconNode as list } from '@tabler/icons-react/icons/IconListCheck';
import { __iconNode as meal } from '@tabler/icons-react/icons/IconToolsKitchen2';
import { __iconNode as message } from '@tabler/icons-react/icons/IconMessage';
import { __iconNode as microphone } from '@tabler/icons-react/icons/IconMicrophone';
import { __iconNode as move } from '@tabler/icons-react/icons/IconArrowsMove';
import { __iconNode as music } from '@tabler/icons-react/icons/IconMusic';
import { __iconNode as note } from '@tabler/icons-react/icons/IconNote';
import { __iconNode as object } from '@tabler/icons-react/icons/IconCube';
import { __iconNode as pencil } from '@tabler/icons-react/icons/IconPencil';
import { __iconNode as person } from '@tabler/icons-react/icons/IconUser';
import { __iconNode as phone } from '@tabler/icons-react/icons/IconPhone';
import { __iconNode as photo } from '@tabler/icons-react/icons/IconPhoto';
import { __iconNode as pin } from '@tabler/icons-react/icons/IconMapPin';
import { __iconNode as podcast } from '@tabler/icons-react/icons/IconBroadcast';
import { __iconNode as plane } from '@tabler/icons-react/icons/IconPlane';
import { __iconNode as plus } from '@tabler/icons-react/icons/IconPlus';
import { __iconNode as quote } from '@tabler/icons-react/icons/IconQuote';
import { __iconNode as refresh } from '@tabler/icons-react/icons/IconRefresh';
import { __iconNode as repository } from '@tabler/icons-react/icons/IconGitBranch';
import { __iconNode as route } from '@tabler/icons-react/icons/IconRoute';
import { __iconNode as ruler } from '@tabler/icons-react/icons/IconRuler';
import { __iconNode as screenshot } from '@tabler/icons-react/icons/IconScreenshot';
import { __iconNode as search } from '@tabler/icons-react/icons/IconSearch';
import { __iconNode as send } from '@tabler/icons-react/icons/IconSend';
import { __iconNode as share } from '@tabler/icons-react/icons/IconShare';
import { __iconNode as shapes } from '@tabler/icons-react/icons/IconShape';
import { __iconNode as star } from '@tabler/icons-react/icons/IconStar';
import { __iconNode as steps } from '@tabler/icons-react/icons/IconHistory';
import { __iconNode as tag } from '@tabler/icons-react/icons/IconTag';
import { __iconNode as terminal } from '@tabler/icons-react/icons/IconTerminal';
import { __iconNode as text } from '@tabler/icons-react/icons/IconFileText';
import { __iconNode as thread } from '@tabler/icons-react/icons/IconMessages';
import { __iconNode as trash } from '@tabler/icons-react/icons/IconTrash';
import { __iconNode as video } from '@tabler/icons-react/icons/IconVideo';
import { __iconNode as clock } from '@tabler/icons-react/icons/IconClock';
import { __iconNode as flag } from '@tabler/icons-react/icons/IconFlag';
import { __iconNode as house } from '@tabler/icons-react/icons/IconHome';
import { __iconNode as mail } from '@tabler/icons-react/icons/IconMail';
import { __iconNode as openBook } from '@tabler/icons-react/icons/IconBook2';
import { __iconNode as world } from '@tabler/icons-react/icons/IconWorld';
import { lineage } from './classes.js';

export type IconShape = typeof message;

/**
 * The icon for each class in Chronicle's schema, and the only place one is chosen.
 * A class with none here takes its parent's, so `CheckInAction` could be left out
 * and still look like communicating. The test fails on a name that isn't in
 * the schema, and on a class that comes down to one of the plain icons at the end.
 */
export const ICONS: Record<string, IconShape> = {
  // What you did
  AcceptAction: check,
  AddAction: plus,
  AnnotateAction: highlight,
  AssessAction: star,
  BookmarkAction: bookmark,
  CallAction: phone,
  CancelAction: cross,
  CheckInAction: checkIn,
  CommunicateAction: message,
  CompleteAction: check,
  ConsumeAction: eye,
  CreateAction: pencil,
  DeleteAction: trash,
  DrinkAction: drink,
  EatAction: meal,
  ExecuteAction: terminal,
  ExperienceAction: hourglass,
  FindAction: search,
  FollowAction: follow,
  InteractAction: person,
  JoinAction: join,
  LeaveAction: leave,
  ListenAction: headphones,
  MeasureAction: activity,
  MessageAction: message,
  MoveAction: move,
  NavigateAction: route,
  OrganizeAction: folder,
  PhotographAction: camera,
  PlanAction: list,
  PublishAction: send,
  QuoteAction: quote,
  ReactAction: heart,
  ReadAction: book,
  RecordAction: microphone,
  RejectAction: cross,
  RespondAction: comment,
  ScreenshotAction: screenshot,
  ShareAction: share,
  SleepAction: bed,
  TradeAction: cash,
  TravelAction: plane,
  UnlikeAction: heartOff,
  UpdateAction: refresh,
  VisitAction: pin,
  WatchAction: film,

  // People and groups
  Agent: person,
  MusicGroup: group,
  Organization: building,
  SoftwareAgent: bot,

  // Things people make
  AIModel: ai,
  Article: article,
  AudioObject: audio,
  Book: book,
  Calendar: calendar,
  Changeset: commit,
  Channel: channel,
  Collection: folder,
  CreativeWork: text,
  ImageObject: photo,
  MediaObject: file,
  Message: message,
  MovingImage: film,
  MusicAlbum: album,
  MusicRecording: music,
  Note: note,
  PodcastEpisode: podcast,
  PodcastSeries: podcast,
  Post: send,
  Project: list,
  Query: search,
  Quotation: quote,
  Repository: repository,
  Response: comment,
  Revision: steps,
  Software: app,
  SoftwareSourceCode: code,
  StillImage: photo,
  Thread: thread,
  VideoObject: video,

  // Places, times and stretches
  CallSession: phone,
  DeviceSession: device,
  Event: calendar,
  Journey: route,
  Location: pin,
  Place: pin,
  Relationship: link,
  Session: hourglass,
  SleepSession: bed,
  SleepStage: bed,
  Tenure: briefcase,

  // Everything else
  Command: terminal,
  DefinedTerm: tag,
  Device: device,
  FinancialAccount: cash,
  FinancialPosting: cash,
  FinancialTransaction: cash,
  Meal: meal,
  MonetaryAmount: cash,
  PaymentCard: card,
  PhysicalObject: object,
  ProductModel: object,
  Realm: world,
  Selector: highlight,
  Tag: tag,
  Task: check,

  // Plain ones, for the classes at the top that say little
  Action: activity,
  Base: shapes,
  Entity: shapes,
  Intangible: shapes,
  StructuredValue: ruler,
};
/** The few things with an icon that aren't a class: parts of a life, on the timeline. */
export const SIGNS = {
  doing: clock,
  email: mail,
  event: flag,
  home: house,
  pursuit: star,
  story: openBook,
  trip: plane,
} satisfies Record<string, IconShape>;
export type Sign = keyof typeof SIGNS;

export const PLAIN = ['Action', 'Base', 'Entity', 'Intangible', 'StructuredValue'];

/** The class whose icon this one takes: its own, or its closest parent's. */
export const iconClass = (type: string) => lineage(type).find(t => t in ICONS) ?? 'Entity';
export const iconFor = (type: string): IconShape => ICONS[iconClass(type)];
