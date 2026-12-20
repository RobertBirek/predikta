import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes, Navigate, Outlet, useLocation } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { BrandingProvider } from "@/contexts/BrandingContext";
import { SeoProvider } from "@/features/seo/SeoProvider";
import DrawsRouteGuard from "@/components/draws/DrawsRouteGuard";
import CookieConsent from "@/components/CookieConsent";
import SiteLinks from "@/components/SiteLinks";
import { CookiesInfo, ResponsibleUse } from "@/pages/PrivacyInfo";
import PublicMaintenanceGuard from "@/components/PublicMaintenanceGuard";
import ProtectedRoute from "@/components/ProtectedRoute";
import SetupGuard from "@/components/SetupGuard";
import ErrorBoundary from "@/components/ErrorBoundary";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";

// Layouts
import UserLayout from "@/layouts/UserLayout";
import AdminLayout from "@/layouts/AdminLayout";
import PublicLayout from "@/layouts/PublicLayout";

// Route-level chunks keep the initial shell small while preserving existing route behavior.
const LoginPage = lazy(() => import("@/pages/LoginPage"));
const RegisterPage = lazy(() => import("@/pages/RegisterPage"));
const ForgotPasswordPage = lazy(() => import("@/pages/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("@/pages/ResetPasswordPage"));
const LegalDocumentPage = lazy(() => import("@/pages/LegalDocumentPage"));
const LegalAcceptancePage = lazy(() => import("@/pages/LegalAcceptancePage"));
const SetupWizardPage = lazy(() => import("@/pages/SetupWizardPage"));
const OnboardingPage = lazy(() => import("@/pages/OnboardingPage"));
const DashboardPage = lazy(() => import("@/pages/DashboardPage"));
const ProfilePage = lazy(() => import("@/pages/ProfilePage"));
const SettingsPage = lazy(() => import("@/pages/SettingsPage"));
const PaymentsPage = lazy(() => import("@/pages/PaymentsPage"));
const NotificationsPage = lazy(() => import("@/pages/NotificationsPage"));
const AboutPage = lazy(() => import("@/pages/AboutPage"));
const UserLogsPage = lazy(() => import("@/pages/UserLogsPage"));
const SupportPage = lazy(() => import("@/pages/SupportPage"));
const SurveysPage = lazy(() => import("@/pages/SurveysPage"));
const AdminDashboardPage = lazy(() => import("@/pages/admin/AdminDashboardPage"));
const AdminUsersPage = lazy(() => import("@/pages/admin/AdminUsersPage"));
const AdminUserDetailsPage = lazy(() => import("@/pages/admin/AdminUserDetailsPage"));
const AdminGroupsPage = lazy(() => import("@/pages/admin/AdminGroupsPage"));
const AdminRolesPage = lazy(() => import("@/pages/admin/AdminRolesPage"));
const AdminModulesPage = lazy(() => import("@/pages/admin/AdminModulesPage"));
const AdminAuditLogPage = lazy(() => import("@/pages/admin/AdminAuditLogPage"));
const AdminSettingsLayout = lazy(() => import("@/pages/admin/settings/AdminSettingsLayout"));
const CompanySettingsPage = lazy(() => import("@/pages/admin/settings/CompanySettingsPage"));
const BrandingSettingsPage = lazy(() => import("@/pages/admin/settings/BrandingSettingsPage"));
const AuthSettingsPage = lazy(() => import("@/pages/admin/settings/AuthSettingsPage"));
const RegistrationSettingsPage = lazy(() => import("@/pages/admin/settings/RegistrationSettingsPage"));
const SmtpSettingsPage = lazy(() => import("@/pages/admin/settings/SmtpSettingsPage"));
const EmailTemplatesPage = lazy(() => import("@/pages/admin/settings/EmailTemplatesPage"));
const LegalDocumentsSettingsPage = lazy(() => import("@/pages/admin/settings/LegalDocumentsSettingsPage"));
const MaintenanceSettingsPage = lazy(() => import("@/pages/admin/settings/MaintenanceSettingsPage"));
const WebhooksSettingsPage = lazy(() => import("@/pages/admin/settings/WebhooksSettingsPage"));
const DatabaseSettingsPage = lazy(() => import("@/pages/admin/settings/DatabaseSettingsPage"));
const WidgetLabSettingsPage = lazy(() => import("@/pages/admin/settings/WidgetLabSettingsPage"));
const WidgetLabLibraryPage = lazy(() => import("@/pages/admin/settings/WidgetLabLibraryPage"));
const SocialMediaSettingsPage = lazy(() => import("@/pages/admin/settings/SocialMediaSettingsPage"));
const AnalyticsSettingsPage = lazy(() => import("@/pages/admin/settings/AnalyticsSettingsPage"));
const PaymentsSettingsPage = lazy(() => import("@/pages/admin/settings/PaymentsSettingsPage"));
const ApiKeysSettingsPage = lazy(() => import("@/pages/admin/settings/ApiKeysSettingsPage"));
const FeatureFlagsSettingsPage = lazy(() => import("@/pages/admin/settings/FeatureFlagsSettingsPage"));
const AnnouncementsSettingsPage = lazy(() => import("@/pages/admin/settings/AnnouncementsSettingsPage"));
const StorageSettingsPage = lazy(() => import("@/pages/admin/settings/StorageSettingsPage"));
const JobsSettingsPage = lazy(() => import("@/pages/admin/settings/JobsSettingsPage"));
const ComplianceSettingsPage = lazy(() => import("@/pages/admin/settings/ComplianceSettingsPage"));
const SubscriptionsSettingsPage = lazy(() => import("@/pages/admin/settings/SubscriptionsSettingsPage"));
const SupportSettingsPage = lazy(() => import("@/pages/admin/settings/SupportSettingsPage"));
const EmailOutboxPage = lazy(() => import("@/pages/admin/settings/EmailOutboxPage"));
const AdsSettingsPage = lazy(() => import("@/pages/admin/settings/AdsSettingsPage"));
const SurveysSettingsPage = lazy(() => import("@/pages/admin/settings/SurveysSettingsPage"));
const AiSettingsPage = lazy(() => import("@/pages/admin/settings/ai/AiSettingsPage"));
const AiProviderFormPage = lazy(() => import("@/pages/admin/settings/ai/AiProviderFormPage"));
const AiProviderDetailsPage = lazy(() => import("@/pages/admin/settings/ai/AiProviderDetailsPage"));
const LandingPage = lazy(() => import("@/pages/LandingPage"));
const FeaturesPage = lazy(() => import("@/pages/FeaturesPage"));
const PricingPage = lazy(() => import("@/pages/PricingPage"));
const ContactPage = lazy(() => import("@/pages/ContactPage"));
const BlogListPage = lazy(() => import("@/pages/BlogListPage"));
const BlogPostPage = lazy(() => import("@/pages/BlogPostPage"));
const LandingBuilderPage = lazy(() => import("@/pages/admin/LandingBuilderPage"));
const PromptGeneratorPage = lazy(() => import("@/pages/admin/tools/PromptGeneratorPage"));
const UserReviewsPage = lazy(() => import("@/pages/UserReviewsPage"));
const AdminReviewsPage = lazy(() => import("@/pages/admin/AdminReviewsPage"));
const BlogAdminListPage = lazy(() => import("@/pages/admin/BlogListPage"));
const BlogFormPage = lazy(() => import("@/pages/admin/BlogFormPage"));
const BlogCategoriesPage = lazy(() => import("@/pages/admin/BlogCategoriesPage"));
const PreviewPage = lazy(() => import("@/pages/PreviewPage"));
const SeoSettingsPage = lazy(() => import("@/pages/admin/settings/SeoSettingsPage"));
const MenuPage = lazy(() => import("@/pages/admin/MenuPage"));
const NewsletterAdminPage = lazy(() => import("@/pages/admin/NewsletterPage"));
const ContactSubmissionsPage = lazy(() => import("@/pages/admin/ContactSubmissionsPage"));
const CookieConsentSettingsPage = lazy(() => import("@/pages/admin/settings/CookieConsentSettingsPage"));
const SectionTemplatesPage = lazy(() => import("@/pages/admin/SectionTemplatesPage"));
const ExportImportPage = lazy(() => import("@/pages/admin/ExportImportPage"));
const RedirectsPage = lazy(() => import("@/pages/admin/RedirectsPage"));
const ErrorPagesPage = lazy(() => import("@/pages/admin/ErrorPagesPage"));
const AnnouncementBarPage = lazy(() => import("@/pages/admin/AnnouncementBarPage"));
const CustomFormsPage = lazy(() => import("@/pages/admin/CustomFormsPage"));
const SectionAnalyticsPage = lazy(() => import("@/pages/admin/SectionAnalyticsPage"));
const SocialPreviewPage = lazy(() => import("@/pages/admin/tools/SocialPreviewPage"));
const AutomationsPage = lazy(() => import("@/pages/admin/AutomationsPage"));
const LiveChatSettingsPage = lazy(() => import("@/pages/admin/LiveChatSettingsPage"));
const SitemapPage = lazy(() => import("@/pages/SitemapPage"));
const NewsletterConfirmPage = lazy(() => import("@/pages/NewsletterConfirmPage"));
const ReusableBlocksPage = lazy(() => import("@/pages/admin/ReusableBlocksPage"));
const NewInstancePage = lazy(() => import("@/pages/admin/NewInstancePage"));
const AiSeoAnalysisPage = lazy(() => import("@/pages/admin/tools/AiSeoAnalysisPage"));
const PageStatisticsPage = lazy(() => import("@/pages/admin/PageStatisticsPage"));
const ContentCalendarPage = lazy(() => import("@/pages/admin/ContentCalendarPage"));
const AutoReplySettingsPage = lazy(() => import("@/pages/admin/settings/AutoReplySettingsPage"));
const DrawsDashboard = lazy(() => import("@/pages/draws/DrawsDashboardPage"));
const DrawsHistory = lazy(() => import("@/pages/draws/DrawsHistoryPage"));
const DrawsGames = lazy(() => import("@/pages/draws/DrawsGamesPage"));
const DrawsGameDetails = lazy(() => import("@/pages/draws/DrawsGameDetailsPage"));
const DrawsWinnings = lazy(() => import("@/pages/draws/DrawsWinningsPage"));
const DrawsStatistics = lazy(() => import("@/pages/draws/DrawsStatisticsPage"));
const DrawsGenerator = lazy(() => import("@/pages/draws/DrawsGeneratorPage"));
const DrawsAi = lazy(() => import("@/pages/draws/DrawsAiPage"));
const DrawsFavorites = lazy(() => import("@/pages/draws/DrawsFavoritesPage"));
const DrawsTickets = lazy(() => import("@/pages/draws/DrawsTicketsPage"));
const DrawsMyPlays = lazy(() => import("@/pages/draws/DrawsMyPlaysPage"));
const DrawsAnalyticsLab = lazy(() => import("@/pages/draws/DrawsAnalyticsLabPage"));
const DrawsCatalog = lazy(() => import("@/pages/draws/DrawsCatalogPage"));
const DrawsCheckNumbers = lazy(() => import("@/pages/draws/DrawsCheckNumbersPage"));
const DrawsCompareGames = lazy(() => import("@/pages/draws/DrawsCompareGamesPage"));
const DrawsMillionaireSim = lazy(() => import("@/pages/draws/DrawsMillionaireSimPage"));
const DrawsDream = lazy(() => import("@/pages/draws/DrawsDreamPage"));
const DrawsAiVsRandom = lazy(() => import("@/pages/draws/DrawsAiVsRandomPage"));
const DrawsLocations = lazy(() => import("@/pages/draws/DrawsLocationsPage"));
const DrawsImport = lazy(() => import("@/pages/draws/DrawsImportPage"));
const DrawsSync = lazy(() => import("@/pages/draws/DrawsSyncPage"));
const DrawsSettings = lazy(() => import("@/pages/admin/draws/DrawsSettingsPage"));
const NotFound = lazy(() => import("@/pages/NotFound"));

function JournalRedirect() {
  const { search } = useLocation();
  return <Navigate to={{ pathname: "/draws/plays", search }} replace />;
}

const App = () => (
  <AuthProvider>
    <BrandingProvider>
      <SeoProvider>
        <ThemeProvider>
          <TooltipProvider>
            <Toaster />
            <Sonner />
            <BrowserRouter>
              <SetupGuard>
                <ErrorBoundary>
                  <CookieConsent />
                  <Suspense fallback={<LoadingState title="Ładowanie widoku" />}>
                    <Routes>
                      <Route element={<PublicMaintenanceGuard />}>
                        {/* Public routes */}
                        <Route element={<PublicLayout />}>
                          <Route index element={<LandingPage />} />
                          <Route path="funkcje" element={<FeaturesPage />} />
                          <Route path="cennik" element={<PricingPage />} />
                          <Route path="kontakt" element={<ContactPage />} />
                          <Route path="cookies" element={<CookiesInfo />} />
                          <Route path="odpowiedzialna-gra" element={<ResponsibleUse />} />
                          <Route path="blog" element={<BlogListPage />} />
                          <Route path="blog/:slug" element={<BlogPostPage />} />
                        </Route>
                        <Route path="/sitemap.xml" element={<SitemapPage />} />
                        <Route path="/podglad/:page" element={<PreviewPage />} />

                        {/* Wspólna stopka bez śledzenia odsłon na stronach konta i potwierdzania adresu. */}
                        <Route
                          element={
                            <>
                              <Outlet />
                              <footer>
                                <SiteLinks />
                              </footer>
                            </>
                          }
                        >
                          <Route path="/newsletter/confirm/:token?" element={<NewsletterConfirmPage />} />
                          <Route path="/login" element={<LoginPage />} />
                          <Route path="/register" element={<RegisterPage />} />
                          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                          <Route path="/reset-password" element={<ResetPasswordPage />} />
                          <Route path="/terms" element={<LegalDocumentPage documentKey="terms" />} />
                          <Route
                            path="/security-policy"
                            element={<LegalDocumentPage documentKey="security_policy" />}
                          />
                          <Route path="/privacy-policy" element={<LegalDocumentPage documentKey="privacy_policy" />} />
                        </Route>
                      </Route>
                      <Route path="/setup" element={<SetupWizardPage />} />

                      {/* Onboarding */}
                      <Route
                        path="/onboarding"
                        element={
                          <ProtectedRoute>
                            <OnboardingPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/legal/accept"
                        element={
                          <ProtectedRoute>
                            <LegalAcceptancePage />
                          </ProtectedRoute>
                        }
                      />

                      {/* User area */}
                      <Route
                        element={
                          <ProtectedRoute>
                            <UserLayout />
                          </ProtectedRoute>
                        }
                      >
                        <Route path="/dashboard" element={<DashboardPage />} />
                        <Route path="/profile" element={<ProfilePage />} />
                        <Route path="/settings" element={<SettingsPage />} />
                        <Route path="/payments" element={<PaymentsPage />} />
                        <Route path="/notifications" element={<NotificationsPage />} />
                        <Route path="/about" element={<AboutPage />} />
                        <Route path="/logs" element={<UserLogsPage />} />
                        <Route path="/support" element={<SupportPage />} />
                        <Route path="/surveys" element={<SurveysPage />} />
                        <Route path="/opinie" element={<UserReviewsPage />} />
                        {/* Domain: draws */}
                        <Route element={<DrawsRouteGuard />}>
                          <Route path="/draws" element={<DrawsDashboard />} />
                          <Route path="/draws/history" element={<DrawsHistory />} />
                          <Route path="/draws/games" element={<DrawsGames />} />
                          <Route path="/draws/games/:gameId" element={<DrawsGameDetails />} />
                          <Route path="/draws/winnings" element={<DrawsWinnings />} />
                          <Route path="/draws/statistics" element={<DrawsStatistics />} />
                          <Route path="/draws/generator" element={<DrawsGenerator />} />
                          <Route path="/draws/ai" element={<DrawsAi />} />
                          <Route path="/draws/favorites" element={<DrawsFavorites />} />
                          <Route path="/draws/tickets" element={<DrawsTickets />} />
                          <Route path="/draws/journal" element={<JournalRedirect />} />
                          <Route path="/draws/plays" element={<DrawsMyPlays />} />
                          <Route path="/draws/analytics-lab" element={<DrawsAnalyticsLab />} />
                          <Route path="/draws/catalog" element={<DrawsCatalog />} />
                          <Route path="/draws/locations" element={<DrawsLocations />} />
                          <Route path="/draws/check-numbers" element={<DrawsCheckNumbers />} />
                          <Route path="/draws/compare" element={<DrawsCompareGames />} />
                          <Route path="/draws/millionaire-sim" element={<DrawsMillionaireSim />} />
                          <Route path="/draws/dream" element={<DrawsDream />} />
                          <Route path="/draws/ai-vs-random" element={<DrawsAiVsRandom />} />
                          <Route path="/draws/import" element={<Navigate to="/admin/draws/import" replace />} />
                          <Route path="/draws/sync" element={<Navigate to="/admin/draws/sync" replace />} />
                          {/* Legacy redirects */}
                          <Route path="/business/draws" element={<Navigate to="/draws" replace />} />
                          <Route path="/business/draws/*" element={<Navigate to="/draws" replace />} />
                        </Route>
                      </Route>

                      {/* Admin area */}
                      <Route
                        element={
                          <ProtectedRoute requireAdmin>
                            <AdminLayout />
                          </ProtectedRoute>
                        }
                      >
                        <Route path="/admin" element={<AdminDashboardPage />} />
                        <Route path="/admin/profile" element={<ProfilePage />} />
                        <Route path="/admin/users" element={<AdminUsersPage />} />
                        <Route path="/admin/users/:userId" element={<AdminUserDetailsPage />} />
                        <Route path="/admin/groups" element={<AdminGroupsPage />} />
                        <Route path="/admin/roles" element={<AdminRolesPage />} />
                        <Route path="/admin/modules" element={<AdminModulesPage />} />
                        <Route path="/admin/audit-log" element={<AdminAuditLogPage />} />
                        <Route element={<DrawsRouteGuard />}>
                          <Route path="/admin/draws" element={<DrawsDashboard />} />
                          <Route path="/admin/draws/import" element={<DrawsImport />} />
                          <Route path="/admin/draws/sync" element={<DrawsSync />} />
                          <Route path="/admin/draws/statistics" element={<DrawsStatistics />} />
                          <Route path="/admin/draws/settings" element={<DrawsSettings />} />
                        </Route>
                        <Route path="/admin/landing" element={<LandingBuilderPage />} />
                        <Route path="/admin/blog" element={<BlogAdminListPage />} />
                        <Route path="/admin/blog/categories" element={<BlogCategoriesPage />} />
                        <Route path="/admin/blog/:id" element={<BlogFormPage />} />
                        <Route path="/admin/menu" element={<MenuPage />} />
                        <Route path="/admin/newsletter" element={<NewsletterAdminPage />} />
                        <Route path="/admin/contact-submissions" element={<ContactSubmissionsPage />} />
                        <Route path="/admin/reviews" element={<AdminReviewsPage />} />
                        <Route path="/admin/section-templates" element={<SectionTemplatesPage />} />
                        <Route path="/admin/export-import" element={<ExportImportPage />} />
                        <Route path="/admin/redirects" element={<RedirectsPage />} />
                        <Route path="/admin/error-pages" element={<ErrorPagesPage />} />
                        <Route path="/admin/announcement-bar" element={<AnnouncementBarPage />} />
                        <Route path="/admin/custom-forms" element={<CustomFormsPage />} />
                        <Route path="/admin/section-analytics" element={<SectionAnalyticsPage />} />
                        <Route path="/admin/tools/social-preview" element={<SocialPreviewPage />} />
                        <Route path="/admin/tools/prompt-generator" element={<PromptGeneratorPage />} />
                        <Route path="/admin/automations" element={<AutomationsPage />} />
                        <Route path="/admin/live-chat" element={<LiveChatSettingsPage />} />
                        <Route path="/admin/reusable-blocks" element={<ReusableBlocksPage />} />
                        <Route path="/admin/tools/ai-seo" element={<AiSeoAnalysisPage />} />
                        <Route path="/admin/page-statistics" element={<PageStatisticsPage />} />
                        <Route path="/admin/content-calendar" element={<ContentCalendarPage />} />
                        <Route path="/admin/instances/new" element={<NewInstancePage />} />
                        <Route path="/admin/settings" element={<AdminSettingsLayout />}>
                          <Route index element={<Navigate to="/admin/settings/company" replace />} />
                          <Route path="company" element={<CompanySettingsPage />} />
                          <Route path="branding" element={<BrandingSettingsPage />} />
                          <Route path="auth" element={<AuthSettingsPage />} />
                          <Route path="registration" element={<RegistrationSettingsPage />} />
                          <Route path="smtp" element={<SmtpSettingsPage />} />
                          <Route path="email-outbox" element={<EmailOutboxPage />} />
                          <Route path="email-templates" element={<EmailTemplatesPage />} />
                          <Route path="legal" element={<LegalDocumentsSettingsPage />} />
                          <Route path="maintenance" element={<MaintenanceSettingsPage />} />
                          <Route path="cookies" element={<CookieConsentSettingsPage />} />
                          <Route path="webhooks" element={<WebhooksSettingsPage />} />
                          <Route path="database" element={<DatabaseSettingsPage />} />
                          <Route path="widgetlab" element={<WidgetLabSettingsPage />} />
                          <Route path="widgetlab/library" element={<WidgetLabLibraryPage />} />
                          <Route path="seo" element={<SeoSettingsPage />} />
                          <Route path="social-media" element={<SocialMediaSettingsPage />} />
                          <Route path="analytics" element={<AnalyticsSettingsPage />} />
                          <Route path="payments" element={<PaymentsSettingsPage />} />
                          <Route path="api" element={<ApiKeysSettingsPage />} />
                          <Route path="feature-flags" element={<FeatureFlagsSettingsPage />} />
                          <Route path="announcements" element={<AnnouncementsSettingsPage />} />
                          <Route path="storage" element={<StorageSettingsPage />} />
                          <Route path="jobs" element={<JobsSettingsPage />} />
                          <Route path="compliance" element={<ComplianceSettingsPage />} />
                          <Route path="subscriptions" element={<SubscriptionsSettingsPage />} />
                          <Route path="support" element={<SupportSettingsPage />} />
                          <Route path="ads" element={<AdsSettingsPage />} />
                          <Route path="surveys" element={<SurveysSettingsPage />} />
                          <Route path="auto-reply" element={<AutoReplySettingsPage />} />
                          <Route path="ai" element={<AiSettingsPage />} />
                          <Route path="ai/providers" element={<Navigate to="/admin/settings/ai" replace />} />
                          <Route path="ai/providers/new" element={<AiProviderFormPage />} />
                          <Route path="ai/providers/:providerId" element={<AiProviderDetailsPage />} />
                          <Route path="ai/providers/:providerId/edit" element={<AiProviderFormPage />} />
                        </Route>
                      </Route>

                      <Route path="*" element={<NotFound />} />
                    </Routes>
                  </Suspense>
                </ErrorBoundary>
              </SetupGuard>
            </BrowserRouter>
          </TooltipProvider>
        </ThemeProvider>
      </SeoProvider>
    </BrandingProvider>
  </AuthProvider>
);

export default App;
