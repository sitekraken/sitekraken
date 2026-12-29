import React, { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { modal } from "./dialogs.js";
import { esc } from "../app/static/charts.js";
import { imagePNG } from "../app/static/appearance.js";
import { fieldError, toast } from "../app/static/forms.js";

const person = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"
  stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
  <circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>
</svg>`;

function MenuIcon({ children }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

function editProfile(account, update) {
  modal(
    "Edit profile",
    `<form id="profile-form">
      <div class="profile-photo">
        <label class="photo-upload">
          <span class="account-avatar" aria-hidden="true">${person}<img alt=""></span>
          <span class="photo-upload-badge" aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 16V4m-5 5 5-5 5 5M5 16v4h14v-4"/>
            </svg>
          </span>
          <input type="file" aria-label="Upload profile photo" accept="image/png,image/jpeg,image/webp" aria-describedby="photo-help">
        </label>
        <div>
          <b>Profile photo</b>
          <p id="photo-help">Drop a photo or click the circle to browse. PNG, JPEG, or WebP up to 2 MB.</p>
          <p class="photo-status" role="status"></p>
          <button type="button" class="remove-photo">Remove photo</button>
        </div>
      </div>
      <input type="hidden" name="avatar">
      <label>Display name
        <input name="display_name" autocomplete="name" maxlength="80" value="${esc(account.display_name)}">
      </label>
      <label>Sign-in email
        <input type="email" readonly value="${esc(account.email)}">
      </label>
      <button class="black">Save profile</button>
    </form>`,
    async (values) => {
      const { display_name, avatar } = await api(
        "account",
        "PATCH",
        Object.fromEntries(values),
      );
      update({ display_name, avatar });
      document.getElementById("profile-form")?.closest("dialog").close();
      toast("Profile saved");
    },
  );
  const form = document.getElementById("profile-form");
  const photo = form.querySelector("[type=file]");
  const drop = form.querySelector(".profile-photo");
  const preview = form.querySelector(".account-avatar img");
  const remove = form.querySelector(".remove-photo");
  const status = form.querySelector(".photo-status");
  let revision = 0;
  function showPhoto(value, message = "") {
    form.elements.avatar.value = value;
    if (value) preview.src = "data:image/png;base64," + value;
    else preview.removeAttribute("src");
    preview.hidden = !value;
    drop.dataset.hasPhoto = Boolean(value);
    remove.hidden = !value;
    status.textContent = message;
    status.removeAttribute("data-error");
    photo.setCustomValidity("");
    fieldError(photo, "");
  }
  showPhoto(account.avatar);
  remove.onclick = () => {
    revision++;
    photo.value = "";
    showPhoto("");
    photo.focus();
  };
  async function upload(files) {
    const file = files[0];
    if (!file) return;
    const count = files.length;
    const current = ++revision;
    photo.value = "";
    status.removeAttribute("data-error");
    status.textContent = "Preparing photo…";
    photo.setCustomValidity("Wait for the photo to finish processing.");
    try {
      if (count !== 1) throw Error();
      const value = await imagePNG(file, true);
      if (current === revision) showPhoto(value, "Photo ready to save.");
    } catch {
      if (current !== revision) return;
      photo.setCustomValidity("");
      fieldError(photo, "");
      status.dataset.error = "";
      status.textContent =
        count === 1
          ? "Choose a valid PNG, JPEG, or WebP image up to 2 MB."
          : "Drop one photo at a time.";
    }
  }
  photo.onchange = () => upload(photo.files);
  drop.ondragover = (event) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    drop.classList.add("dragging");
  };
  drop.ondragleave = (event) => {
    if (!drop.contains(event.relatedTarget)) drop.classList.remove("dragging");
  };
  drop.ondrop = (event) => {
    event.preventDefault();
    drop.classList.remove("dragging");
    upload(event.dataTransfer.files);
  };
}

export function AccountMenu({ account, update, signOut }) {
  const root = useRef(null);
  const button = useRef(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    function outside(event) {
      if (!root.current.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  async function switchTheme() {
    const oldTheme = account.theme;
    const theme = oldTheme === "dark" ? "light" : "dark";
    setSaving(true);
    update({ theme });
    try {
      await api("account", "PATCH", { theme });
    } catch (error) {
      update({ theme: oldTheme });
      toast(error.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div
      className="account-menu"
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(false);
        button.current.focus();
      }}
    >
      <button
        type="button"
        className="account-trigger"
        aria-label="Account menu"
        aria-expanded={open}
        aria-controls="account-options"
        ref={button}
        onClick={() => setOpen(!open)}
      >
        <span className="account-avatar" aria-hidden="true">
          {account.avatar ? (
            <img src={"data:image/png;base64," + account.avatar} alt="" />
          ) : (
            <span dangerouslySetInnerHTML={{ __html: person }} />
          )}
        </span>
        <img src="/chevron-down.svg" alt="" />
      </button>
      <div id="account-options" className="account-options" hidden={!open}>
        <div className="account-summary">
          {account.display_name && <b>{account.display_name}</b>}
          <span>{account.email}</span>
        </div>
        <button
          type="button"
          onClick={() => {
            button.current.focus();
            setOpen(false);
            editProfile(account, update);
          }}
        >
          <MenuIcon>
            <circle cx="12" cy="8" r="3.5" />
            <path d="M5 21v-2a7 7 0 0 1 14 0v2" />
          </MenuIcon>
          Edit profile
        </button>
        <button
          type="button"
          aria-disabled={saving}
          onClick={() => !saving && switchTheme()}
        >
          <MenuIcon>
            {account.theme === "dark" ? (
              <>
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19m0-14-1.4 1.4M6.4 17.6 5 19" />
              </>
            ) : (
              <path d="M20.9 13.3A9 9 0 0 1 10.7 3.1a9 9 0 1 0 10.2 10.2Z" />
            )}
          </MenuIcon>
          {account.theme === "dark"
            ? "Switch to light mode"
            : "Switch to dark mode"}
        </button>
        <button type="button" id="auth" onClick={signOut}>
          <img src="/log-out.svg" alt="" />
          Sign out
        </button>
      </div>
    </div>
  );
}
