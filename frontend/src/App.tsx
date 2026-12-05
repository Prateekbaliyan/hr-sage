import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { LayoutShell } from "./components/LayoutShell";
import { LoginPage } from "./pages/LoginPage";
import { PolicyLibraryPage } from "./pages/PolicyLibraryPage";
import { AboutPage } from "./pages/AboutPage";
import { AdminEvalPage } from "./pages/AdminEvalPage";
import { AdminSettingsPage } from "./pages/AdminSettingsPage";
import { ChatDeskPage } from "./pages/ChatDeskPage";
import { DocumentsManagePage } from "./pages/DocumentsManagePage";
import { EscalationInboxPage } from "./pages/EscalationInboxPage";
import { FaqInsightsPage } from "./pages/FaqInsightsPage";
import { MyRequestsPage } from "./pages/MyRequestsPage";
import { RetrievalDebugPage } from "./pages/RetrievalDebugPage";
import { AdminAuditPage, AdminUsersPage } from "./pages/RolePages";

function ProtectedRoute({
  children,
  roles,
}: {
  children: React.ReactNode;
  roles?: Array<"employee" | "hr" | "admin">;
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div style={{ padding: "2rem", color: "var(--ink-muted)" }}>Loading desk...</div>;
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
                  <DocumentsManagePage heading="Policy Upload &amp; OCR" />
                </ProtectedRoute>
              }
            />
            <Route
              path="admin/documents"
              element={
                <ProtectedRoute roles={["admin"]}>
                  <DocumentsManagePage heading="Documents, Versions &amp; OCR" />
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
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
