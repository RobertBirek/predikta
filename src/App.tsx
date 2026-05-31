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

// Layouts
import UserLayout from "@/layouts/UserLayout";
import AdminLayout from "@/layouts/AdminLayout";

// Auth pages
import LoginPage from "@/pages/LoginPage";
import RegisterPage from "@/pages/RegisterPage";
import ForgotPasswordPage from "@/pages/ForgotPasswordPage";
import ResetPasswordPage from "@/pages/ResetPasswordPage";

// User pages
import DashboardPage from "@/pages/DashboardPage";
import ProfilePage from "@/pages/ProfilePage";
import SettingsPage from "@/pages/SettingsPage";
import NotificationsPage from "@/pages/NotificationsPage";
import AboutPage from "@/pages/AboutPage";
import UserLogsPage from "@/pages/UserLogsPage";
import OnboardingPage from "@/pages/OnboardingPage";

// Admin pages
import AdminDashboardPage from "@/pages/admin/AdminDashboardPage";
import AdminUsersPage from "@/pages/admin/AdminUsersPage";
import AdminGroupsPage from "@/pages/admin/AdminGroupsPage";
import AdminRolesPage from "@/pages/admin/AdminRolesPage";
import AdminAuditLogPage from "@/pages/admin/AdminAuditLogPage";
import AdminModulesPage from "@/pages/admin/AdminModulesPage";
import AdminUserDetailsPage from "@/pages/admin/AdminUserDetailsPage";

// Admin settings
import AdminSettingsLayout from "@/pages/admin/settings/AdminSettingsLayout";
import CompanySettingsPage from "@/pages/admin/settings/CompanySettingsPage";
import BrandingSettingsPage from "@/pages/admin/settings/BrandingSettingsPage";
import AuthSettingsPage from "@/pages/admin/settings/AuthSettingsPage";
import RegistrationSettingsPage from "@/pages/admin/settings/RegistrationSettingsPage";
import SmtpSettingsPage from "@/pages/admin/settings/SmtpSettingsPage";
import EmailTemplatesPage from "@/pages/admin/settings/EmailTemplatesPage";
import MaintenanceSettingsPage from "@/pages/admin/settings/MaintenanceSettingsPage";
import WebhooksSettingsPage from "@/pages/admin/settings/WebhooksSettingsPage";
import DatabaseSettingsPage from "@/pages/admin/settings/DatabaseSettingsPage";
import WidgetLabSettingsPage from "@/pages/admin/settings/WidgetLabSettingsPage";
import AiSettingsPage from "@/pages/admin/settings/ai/AiSettingsPage";
import AiProviderFormPage from "@/pages/admin/settings/ai/AiProviderFormPage";
import AiProviderDetailsPage from "@/pages/admin/settings/ai/AiProviderDetailsPage";

// Setup
import SetupWizardPage from "@/pages/SetupWizardPage";

import NotFound from "./pages/NotFound.tsx";

const queryClient = new QueryClient();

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
              <Routes>
                {/* Public routes */}
                <Route path="/" element={<Navigate to="/login" replace />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/setup" element={<SetupWizardPage />} />

                {/* Onboarding */}
                <Route path="/onboarding" element={<ProtectedRoute><OnboardingPage /></ProtectedRoute>} />

                {/* User area */}
                <Route element={<ErrorBoundary><ProtectedRoute><UserLayout /></ProtectedRoute></ErrorBoundary>}>
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/notifications" element={<NotificationsPage />} />
                  <Route path="/about" element={<AboutPage />} />
                  <Route path="/logs" element={<UserLogsPage />} />
                </Route>

                {/* Admin area */}
                <Route element={<ErrorBoundary><ProtectedRoute requireAdmin><AdminLayout /></ProtectedRoute></ErrorBoundary>}>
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
                    <Route path="email-templates" element={<EmailTemplatesPage />} />
                    <Route path="maintenance" element={<MaintenanceSettingsPage />} />
                    <Route path="webhooks" element={<WebhooksSettingsPage />} />
                    <Route path="database" element={<DatabaseSettingsPage />} />
                    <Route path="widgetlab" element={<WidgetLabSettingsPage />} />
                    <Route path="ai" element={<AiSettingsPage />} />
                    <Route path="ai/providers" element={<Navigate to="/admin/settings/ai" replace />} />
                    <Route path="ai/providers/new" element={<AiProviderFormPage />} />
                    <Route path="ai/providers/:providerId" element={<AiProviderDetailsPage />} />
                    <Route path="ai/providers/:providerId/edit" element={<AiProviderFormPage />} />
                  </Route>
                </Route>

                <Route path="*" element={<NotFound />} />
              </Routes>
            </SetupGuard>
          </BrowserRouter>
        </TooltipProvider>
      </AuthProvider>
      </ThemeProvider>
    </BrandingProvider>
  </QueryClientProvider>
);

export default App;
