import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { BrandingProvider } from "@/contexts/BrandingContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import SetupGuard from "@/components/SetupGuard";
import ErrorBoundary from "@/components/ErrorBoundary";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";

// Layouts
import UserLayout from "@/layouts/UserLayout";
import AdminLayout from "@/layouts/AdminLayout";

const queryClient = new QueryClient();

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
const AiSettingsPage = lazy(() => import("@/pages/admin/settings/ai/AiSettingsPage"));
const AiProviderFormPage = lazy(() => import("@/pages/admin/settings/ai/AiProviderFormPage"));
const AiProviderDetailsPage = lazy(() => import("@/pages/admin/settings/ai/AiProviderDetailsPage"));
const NotFound = lazy(() => import("@/pages/NotFound"));

const App = () => (
  <QueryClientProvider client={queryClient}>
    <BrandingProvider>
      <ThemeProvider>
      <AuthProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <SetupGuard>
              <ErrorBoundary>
                <Suspense fallback={<LoadingState title="Ładowanie widoku" />}>
                  <Routes>
                    {/* Public routes */}
                    <Route path="/" element={<Navigate to="/login" replace />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/register" element={<RegisterPage />} />
                    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                    <Route path="/reset-password" element={<ResetPasswordPage />} />
                    <Route path="/terms" element={<LegalDocumentPage documentKey="terms" />} />
                    <Route path="/security-policy" element={<LegalDocumentPage documentKey="security_policy" />} />
                    <Route path="/privacy-policy" element={<LegalDocumentPage documentKey="privacy_policy" />} />
                    <Route path="/setup" element={<SetupWizardPage />} />

                    {/* Onboarding */}
                    <Route path="/onboarding" element={<ProtectedRoute><OnboardingPage /></ProtectedRoute>} />
                    <Route path="/legal/accept" element={<LegalAcceptancePage />} />

                    {/* User area */}
                    <Route element={<ProtectedRoute><UserLayout /></ProtectedRoute>}>
                      <Route path="/dashboard" element={<DashboardPage />} />
                      <Route path="/profile" element={<ProfilePage />} />
                      <Route path="/settings" element={<SettingsPage />} />
                      <Route path="/payments" element={<PaymentsPage />} />
                      <Route path="/notifications" element={<NotificationsPage />} />
                      <Route path="/about" element={<AboutPage />} />
                      <Route path="/logs" element={<UserLogsPage />} />
                      <Route path="/support" element={<SupportPage />} />
                    </Route>

                    {/* Admin area */}
                    <Route element={<ProtectedRoute requireAdmin><AdminLayout /></ProtectedRoute>}>
                      <Route path="/admin" element={<AdminDashboardPage />} />
                      <Route path="/admin/profile" element={<ProfilePage />} />
                      <Route path="/admin/users" element={<AdminUsersPage />} />
                      <Route path="/admin/users/:userId" element={<AdminUserDetailsPage />} />
                      <Route path="/admin/groups" element={<AdminGroupsPage />} />
                      <Route path="/admin/roles" element={<AdminRolesPage />} />
                      <Route path="/admin/modules" element={<AdminModulesPage />} />
                      <Route path="/admin/audit-log" element={<AdminAuditLogPage />} />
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
                        <Route path="webhooks" element={<WebhooksSettingsPage />} />
                        <Route path="database" element={<DatabaseSettingsPage />} />
                        <Route path="widgetlab" element={<WidgetLabSettingsPage />} />
                        <Route path="widgetlab/library" element={<WidgetLabLibraryPage />} />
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
      </AuthProvider>
      </ThemeProvider>
    </BrandingProvider>
  </QueryClientProvider>
);

export default App;
