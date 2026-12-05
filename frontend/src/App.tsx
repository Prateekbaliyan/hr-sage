import React, { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { LayoutShell } from "./components/LayoutShell";
import { PaperSkeleton } from "./components/PaperSkeleton";

const LoginPage = lazy(() => import("./pages/LoginPage").then((m) => ({ default: m.LoginPage })));
const HomePage = lazy(() => import("./pages/HomePage").then((m) => ({ default: m.HomePage })));
const ChatDeskPage = lazy(() => import("./pages/ChatDeskPage").then((m) => ({ default: m.ChatDeskPage })));
const MyRequestsPage = lazy(() => import("./pages/MyRequestsPage").then((m) => ({ default: m.MyRequestsPage })));
const PolicyLibraryPage = lazy(() => import("./pages/PolicyLibraryPage").then((m) => ({ default: m.PolicyLibraryPage })));
const RetrievalDebugPage = lazy(() => import("./pages/RetrievalDebugPage").then((m) => ({ default: m.RetrievalDebugPage })));
const EscalationInboxPage = lazy(() => import("./pages/EscalationInboxPage").then((m) => ({ default: m.EscalationInboxPage })));
const FaqInsightsPage = lazy(() => import("./pages/FaqInsightsPage").then((m) => ({ default: m.FaqInsightsPage })));
const DocumentsManagePage = lazy(() => import("./pages/DocumentsManagePage").then((m) => ({ default: m.DocumentsManagePage })));
const AdminUsersPage = lazy(() => import("./pages/RolePages").then((m) => ({ default: m.AdminUsersPage })));
const AdminAuditPage = lazy(() => import("./pages/RolePages").then((m) => ({ default: m.AdminAuditPage })));
const AdminSettingsPage = lazy(() => import("./pages/AdminSettingsPage").then((m) => ({ default: m.AdminSettingsPage })));
const AdminEvalPage = lazy(() => import("./pages/AdminEvalPage").then((m) => ({ default: m.AdminEvalPage })));
const AboutPage = lazy(() => import("./pages/AboutPage").then((m) => ({ default: m.AboutPage })));

function RouteFallback() {
  return (
    <div style={{ padding: "1.5rem", maxWidth: "760px", margin: "0 auto" }}>
      <PaperSkeleton lines={6} />
    </div>
  );
}

function ProtectedRoute({
  children,
  roles,
}: {
  children: React.ReactNode;
  roles?: Array<"employee" | "hr" | "admin">;
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div style={{ padding: "2rem", maxWidth: "680px", margin: "2rem auto" }}>
        <PaperSkeleton lines={4} />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/desk" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <LayoutShell />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="/desk" replace />} />
              <Route path="home" element={<HomePage />} />
              <Route path="desk" element={<ChatDeskPage />} />
              <Route path="requests" element={<MyRequestsPage />} />
              <Route path="policies" element={<PolicyLibraryPage />} />
              <Route path="debug" element={<RetrievalDebugPage />} />
              <Route
                path="hr/inbox"
                element={
                  <ProtectedRoute roles={["hr", "admin"]}>
                    <EscalationInboxPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="hr/insights"
                element={
                  <ProtectedRoute roles={["hr", "admin"]}>
                    <FaqInsightsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="hr/upload"
                element={
                  <ProtectedRoute roles={["hr", "admin"]}>
                    <DocumentsManagePage heading="Policy Upload & OCR" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="admin/documents"
                element={
                  <ProtectedRoute roles={["admin"]}>
                    <DocumentsManagePage heading="Documents, Versions & OCR" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="admin/users"
                element={
                  <ProtectedRoute roles={["admin"]}>
                    <AdminUsersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="admin/audit"
                element={
                  <ProtectedRoute roles={["admin"]}>
                    <AdminAuditPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="admin/settings"
                element={
                  <ProtectedRoute roles={["admin"]}>
                    <AdminSettingsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="admin/eval"
                element={
                  <ProtectedRoute roles={["admin"]}>
                    <AdminEvalPage />
                  </ProtectedRoute>
                }
              />
              <Route path="about" element={<AboutPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/desk" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
