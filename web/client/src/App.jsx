import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import Layout from "./components/Layout.jsx";
import Shell from "./components/Shell.jsx";
import { useAuth } from "./components/AuthGate.jsx";
import { CONTENT, MOVED_TO_SOCIAL } from "./lib/routes.js";
import AuthGate, { LoginPage, RequireAuth } from "./components/AuthGate.jsx";
import { JobsProvider } from "./context/JobsContext.jsx";
import { ToastProvider } from "./context/ToastContext.jsx";
import HomePage from "./pages/HomePage.jsx";
import { TEXT_SKILLS } from "./lib/textSkills.js";

// Every page but the home page loads on first visit (smaller first download); Layout shows a placeholder meanwhile.
const SamplePage = lazy(() => import("./pages/SamplePage.jsx"));
const AdminPage = lazy(() => import("./pages/AdminPage.jsx"));
const AccountPage = lazy(() => import("./pages/AccountPage.jsx"));
const BillingPage = lazy(() => import("./pages/BillingPage.jsx"));
const ClonePage = lazy(() => import("./pages/ClonePage.jsx"));
const ComingSoonPage = lazy(() => import("./pages/ComingSoonPage.jsx"));
const FanpagePage = lazy(() => import("./pages/FanpagePage.jsx"));
const FbScanPage = lazy(() => import("./pages/FbScanPage.jsx"));
const HistoryPage = lazy(() => import("./pages/HistoryPage.jsx"));
const CompetitorsPage = lazy(() => import("./pages/CompetitorsPage.jsx"));
const RivalPage = lazy(() => import("./pages/CompetitorsPage.jsx").then((m) => ({ default: m.RivalPage })));
const SharedPage = lazy(() => import("./pages/SharedPage.jsx"));
const ImagePage = lazy(() => import("./pages/ImagePage.jsx"));
const JobPage = lazy(() => import("./pages/JobPage.jsx"));
const LibraryPage = lazy(() => import("./pages/LibraryPage.jsx"));
const LivestreamPage = lazy(() => import("./pages/LivestreamPage.jsx"));
const ThreadsPage = lazy(() => import("./pages/ThreadsPage.jsx"));
const VideoPage = lazy(() => import("./pages/VideoPage.jsx"));
const WritePage = lazy(() => import("./pages/WritePage.jsx"));
const HashtagPage = lazy(() => import("./pages/HashtagPage.jsx"));
const CutReelsPage = lazy(() => import("./pages/CutReelsPage.jsx"));
const LiveRecapPage = lazy(() => import("./pages/LiveRecapPage.jsx"));
const DubPage = lazy(() => import("./pages/DubPage.jsx"));
const CombosPage = lazy(() => import("./pages/CombosPage.jsx"));
const QrPage = lazy(() => import("./pages/QrPage.jsx"));
const MenuBoardPage = lazy(() => import("./pages/MenuBoardPage.jsx"));
const SurveyPage = lazy(() => import("./pages/SurveyPage.jsx"));
const BannerPage = lazy(() => import("./pages/BannerPage.jsx"));
const SalesPage = lazy(() => import("./pages/SalesPage.jsx"));
const PublicMenuPage = lazy(() => import("./pages/PublicMenuPage.jsx"));
const PublicSurveyPage = lazy(() => import("./pages/PublicSurveyPage.jsx"));
const PhotoFixPage = lazy(() => import("./pages/PhotoFixPage.jsx"));
const LegalPage = lazy(() => import("./pages/LegalPage.jsx"));
const UsagePage = lazy(() => import("./pages/UsagePage.jsx"));
const ContentHome = lazy(() => import("./pages/ContentHome.jsx"));
const ToolsPage = lazy(() => import("./pages/ToolsPage.jsx"));
const TextSkillPage = lazy(() => import("./pages/TextSkillPage.jsx"));
const MapsPage = lazy(() => import("./pages/MapsPage.jsx"));
const YelpPage = lazy(() => import("./pages/YelpPage.jsx"));
const InstagramPage = lazy(() => import("./pages/InstagramPage.jsx"));
const MenuPage = lazy(() => import("./pages/MenuPage.jsx"));
const TiktokPage = lazy(() => import("./pages/TiktokPage.jsx"));
const ComparePage = lazy(() => import("./pages/ComparePage.jsx"));
const CampaignPage = lazy(() => import("./pages/CampaignPage.jsx"));

/** Remount the writer when its query (?ref, ?template) changes so the form re-prefills. */
function WriteRoute() {
  const { search } = useLocation();
  return <WritePage key={search} />;
}

const text = (slug) => <TextSkillPage config={TEXT_SKILLS[slug]} />;

/** Each tool's page, by its slug under /content/tools/ (the slugs are the old root paths). */
const TOOLS = {
  fb: <FbScanPage />,
  threads: <ThreadsPage />,
  write: <WriteRoute />,
  clone: <ClonePage />,
  video: <VideoPage />,
  fanpage: <FanpagePage />,
  livestream: <LivestreamPage />,
  image: <ImagePage />,
  tiktok: <TiktokPage />,
  compare: <ComparePage />,
  campaign: <CampaignPage />,
  maps: <MapsPage />,
  yelp: <YelpPage />,
  instagram: <InstagramPage />,
  menu: <MenuPage />,
  hashtag: <HashtagPage />,
  "cut-reels": <CutReelsPage />,
  "live-recap": <LiveRecapPage />,
  dub: <DubPage />,
  "sales-insight": <SalesPage />,
  "photo-fix": <PhotoFixPage />,
  qr: <QrPage />,
  "menu-board": <MenuBoardPage />,
  survey: <SurveyPage />,
  banner: <BannerPage />,
  ...Object.fromEntries(
    ["post-score", "dish-riddle", "story-behind", "weather-post", "gbp-post", "zalo-message", "delivery-menu", "us-occasions", "nextdoor-post", "shop-about", "nearby", "review-compare", "trends", "promo-plan"].map((slug) => [slug, text(slug)]),
  ),
};

/** Old root paths → their /content home, keeping ?ref=, ?from= and the rest of the query. */
const MOVED = {
  ...Object.fromEntries(Object.keys(TOOLS).map((slug) => [slug, `${CONTENT}/tools/${slug}`])),
  dashboard: CONTENT,
  history: `${CONTENT}/history`,
  competitors: `${CONTENT}/competitors`,
  library: `${CONTENT}/library`,
  combos: `${CONTENT}/recipes`,
  account: `${CONTENT}/settings`,
  billing: `${CONTENT}/settings/billing`,
  admin: `${CONTENT}/admin`,
  "skills/tiktok": `${CONTENT}/tools/tiktok`,
};

function Moved({ to }) {
  const { search, hash } = useLocation();
  return <Navigate to={`${to}${search}${hash}`} replace />;
}

/** /jobs/:id → /content/runs/:id */
function MovedRun() {
  const { id } = useParams();
  return <Navigate to={`${CONTENT}/runs/${id}`} replace />;
}

/** Calendar, inbox and review replies belong to Skipli Social now (§2.1): leave the Content bundle. */
function ToSocial({ to }) {
  const { search } = useLocation();
  useEffect(() => {
    window.location.replace(`${to}${search}`);
  }, [to, search]);
  return null;
}

/** Guests get the landing page; a signed-in owner goes straight to Content home. */
function Landing() {
  const { guest } = useAuth();
  return guest ? <HomePage /> : <Navigate to={CONTENT} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthGate>
      <ToastProvider>
        <JobsProvider>
          <Routes>
            {/* The online menu guests open from a table QR: no navbar, no login. */}
            <Route path="m/:id" element={<Suspense fallback={null}><PublicMenuPage /></Suspense>} />
            {/* The table survey guests open from a QR: no navbar, no login. */}
            <Route path="f/:id" element={<Suspense fallback={null}><PublicSurveyPage /></Suspense>} />
            {/* A result shared by its owner: read only, no navbar, no login. */}
            <Route path="s/:token" element={<Suspense fallback={null}><SharedPage /></Suspense>} />

            {/* Content inside the Virral shell (sidebar, no top bar). */}
            <Route path={CONTENT} element={<RequireAuth />}>
              <Route element={<Shell />}>
                <Route index element={<ContentHome />} />
                <Route path="tools" element={<ToolsPage />} />
                {Object.entries(TOOLS).map(([slug, el]) => (
                  <Route key={slug} path={`tools/${slug}`} element={el} />
                ))}
                <Route path="tools/*" element={<Navigate to={`${CONTENT}/tools`} replace />} />
                <Route path="runs/:id" element={<JobPage />} />
                <Route path="recipes" element={<CombosPage />} />
                <Route path="history" element={<HistoryPage />} />
                <Route path="competitors" element={<CompetitorsPage />} />
                <Route path="competitors/:key" element={<RivalPage />} />
                <Route path="library" element={<LibraryPage />} />
                <Route path="samples/:type" element={<SamplePage />} />
                <Route path="settings" element={<AccountPage />} />
                <Route path="settings/usage" element={<UsagePage />} />
                <Route path="settings/billing" element={<BillingPage />} />
                <Route path="admin" element={<AdminPage />} />
                <Route path="skills/:id" element={<ComingSoonPage />} />
                <Route path="*" element={<Navigate to={CONTENT} replace />} />
              </Route>
            </Route>

            {/* Public pages keep the marketing layout. */}
            <Route element={<Layout />}>
              <Route index element={<Landing />} />
              <Route path="samples/:type" element={<SamplePage />} />
              <Route path="login" element={<LoginPage />} />
              <Route path="terms" element={<LegalPage kind="terms" />} />
              <Route path="privacy" element={<LegalPage kind="privacy" />} />
            </Route>

            {Object.entries(MOVED).map(([from, to]) => (
              <Route key={from} path={from} element={<Moved to={to} />} />
            ))}
            <Route path="jobs/:id" element={<MovedRun />} />
            {Object.entries(MOVED_TO_SOCIAL).map(([from, to]) => (
              <Route key={from} path={from} element={<ToSocial to={to} />} />
            ))}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </JobsProvider>
      </ToastProvider>
      </AuthGate>
    </BrowserRouter>
  );
}
