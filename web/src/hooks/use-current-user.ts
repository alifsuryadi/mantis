"use client";

import { useEffect, useState } from "react";

import { ADMIN_USERNAME, auth, type CurrentUser } from "@/lib/auth";

const FALLBACK: CurrentUser = {
  id: "1",
  name: ADMIN_USERNAME,
  username: ADMIN_USERNAME,
  email: "",
  avatar: "",
  role: "operator",
};

export function useCurrentUser(): CurrentUser {
  const [user, setUser] = useState<CurrentUser>(FALLBACK);

  useEffect(() => {
    const u = auth.getCurrentUser();
    if (u) setUser(u);
  }, []);

  return user;
}
