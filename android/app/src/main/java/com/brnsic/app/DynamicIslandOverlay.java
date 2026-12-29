package com.brnsic.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.ClipDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.LayerDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Display;
import android.view.DisplayCutout;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.WindowMetrics;
import android.view.animation.DecelerateInterpolator;
import android.view.animation.OvershootInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;
import java.lang.reflect.Method;
import java.util.List;

public class DynamicIslandOverlay {

    private final Context context;
    private final WindowManager windowManager;
    private WindowManager activeWindowManager;
    private final SharedPreferences prefs;

    private FrameLayout containerView;
    private LinearLayout collapsedPill;
    private LinearLayout expandedCard;
    private int lastBuiltScreenW = 0;
    private int lastBuiltScreenH = 0;
    private DisplayProfile currentProfile = null;

    // Collapsed components (Symmetric Apple-style capsule: Cover on Left + Center Void + Equal-Width Waveform on Right)
    private ImageView collapsedCover;
    private WaveformView collapsedWave;

    // Expanded components
    private ImageView expandedCover;
    private TextView expandedTitle;
    private TextView expandedArtist;
    private WaveformView expandedWave;
    private ImageView expandedCloseBtn;
    private SeekBar expandedSeekBar;
    private TextView expandedTimeCurrent;
    private TextView expandedTimeDuration;
    private ImageView expandedLike;
    private ImageView expandedPrev;
    private ImageView expandedPlayPause;
    private ImageView expandedNext;

    private WindowManager.LayoutParams layoutParams;

    private boolean isAdded = false;
    private boolean isExpanded = false;
    private boolean isPlaying = false;
    private boolean isUserSeeking = false;
    private boolean isDismissed = false;

    private Bitmap currentCover = null;
    private String currentTitle = "Brnsic Music";
    private String currentArtist = "Memutar di latar belakang";
    private long currentPositionMs = 0;
    private long currentDurationMs = 210000;

    private static class DisplayProfile {
        int realWidthPx;
        int realHeightPx;
        int shortSidePx;
        float widthInches;
        float heightInches;
        float diagonalInches;
        float aspectRatio;
        float inchScale;
        float ratioScale;
        int statusBarHeightPx;
        int cutoutWidthPx;
        int cutoutHeightPx;
        int cutoutTopPx;
        int cutoutCenterOffsetPx;
        int pillWidthPx;
        int pillHeightPx;
        int pillSideSlotPx;
        int pillPadHorizPx;
        int pillTopYPx;
        int expandedCardWidthPx;
    }

    private final Handler progressHandler = new Handler(Looper.getMainLooper());
    private final Runnable progressUpdater = new Runnable() {
        @Override
        public void run() {
            if (isPlaying && isExpanded && !isUserSeeking) {
                currentPositionMs += 1000;
                if (currentPositionMs > currentDurationMs) currentPositionMs = currentDurationMs;
                updateProgressUI();
            }
            if (isPlaying && isExpanded) {
                progressHandler.postDelayed(this, 1000);
            }
        }
    };

    public DynamicIslandOverlay(Context context) {
        this.context = context;
        this.windowManager = (WindowManager) context.getSystemService(Context.WINDOW_SERVICE);
        this.prefs = context.getSharedPreferences("brnsic_overlay_prefs", Context.MODE_PRIVATE);
    }

    public static boolean canDrawOverlay(Context context) {
        if (BrnsicAccessibilityService.isRunning()) {
            return true;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return Settings.canDrawOverlays(context);
        }
        return true;
    }

    public void show() {
        if (!canDrawOverlay(context)) return;
        boolean isEnabled = prefs.getBoolean("overlay_enabled", true);
        if (!isEnabled) return;
        if (isDismissed) return;
        if (isAdded) return;

        try {
            DisplayProfile profile = computeDisplayProfile();
            if (containerView == null ||
                profile.realWidthPx != lastBuiltScreenW ||
                profile.realHeightPx != lastBuiltScreenH) {
                currentProfile = profile;
                buildViews();
                lastBuiltScreenW = profile.realWidthPx;
                lastBuiltScreenH = profile.realHeightPx;
            } else {
                currentProfile = profile;
            }

            BrnsicAccessibilityService accService = BrnsicAccessibilityService.getInstance();
            WindowManager targetWm;
            int layoutType;

            if (accService != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
                targetWm = accService.getOverlayWindowManager();
                layoutType = WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY;
            } else {
                targetWm = windowManager;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    layoutType = WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY;
                } else {
                    layoutType = WindowManager.LayoutParams.TYPE_PHONE;
                }
            }

            int flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                    | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                    | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                    | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED;

            layoutParams = new WindowManager.LayoutParams(
                    WindowManager.LayoutParams.WRAP_CONTENT,
                    WindowManager.LayoutParams.WRAP_CONTENT,
                    layoutType,
                    flags,
                    PixelFormat.TRANSLUCENT
            );

            // Allow window touch events directly inside camera punch-hole & status bar cutout
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                layoutParams.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                layoutParams.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            }

            applyPositionConfigInternal();

            targetWm.addView(containerView, layoutParams);
            activeWindowManager = targetWm;
            isAdded = true;

            applyDataToViews();

            // Smooth spring entrance
            View activeView = isExpanded ? expandedCard : collapsedPill;
            if (activeView != null) {
                activeView.setAlpha(0f);
                activeView.setScaleX(0.86f);
                activeView.setScaleY(0.86f);
                activeView.animate()
                        .alpha(1f)
                        .scaleX(1f)
                        .scaleY(1f)
                        .setDuration(220)
                        .setInterpolator(new OvershootInterpolator(0.75f))
                        .start();
            }
        } catch (Exception ignored) {}
    }

    private void applyPositionConfigInternal() {
        if (layoutParams == null) return;

        DisplayProfile profile = currentProfile != null ? currentProfile : computeDisplayProfile();
        String position = prefs.getString("overlay_position", "center");
        int offsetYExtra = prefs.getInt("overlay_offset_y", 0);

        // Align symmetrically around the actual physical camera punch-hole or status bar vertical midpoint
        int safeTopY = Math.max(dpToPx(2), profile.pillTopYPx + offsetYExtra);
        int sideMargin = Math.max(dpToPx(10), Math.round(profile.shortSidePx * 0.032f));

        if (isExpanded) {
            // Always center expanded luxury card horizontally so it never clips off narrow/wide screens
            layoutParams.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
            layoutParams.x = 0;
            layoutParams.y = Math.max(dpToPx(6), safeTopY);
        } else if ("left".equals(position)) {
            layoutParams.gravity = Gravity.TOP | Gravity.START;
            layoutParams.x = sideMargin;
            layoutParams.y = safeTopY;
        } else if ("right".equals(position)) {
            layoutParams.gravity = Gravity.TOP | Gravity.END;
            layoutParams.x = sideMargin;
            layoutParams.y = safeTopY;
        } else {
            layoutParams.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
            // Nudge horizontally ONLY if the centered punch-hole has a tiny hardware offset (<= 8dp)
            layoutParams.x = profile.cutoutCenterOffsetPx;
            layoutParams.y = safeTopY;
        }
    }

    public void applyPositionConfig() {
        if (layoutParams == null || containerView == null || !isAdded) return;
        try {
            DisplayProfile fresh = computeDisplayProfile();
            if (fresh.realWidthPx != lastBuiltScreenW || fresh.realHeightPx != lastBuiltScreenH) {
                reattachWithCurrentMode();
                return;
            }
            currentProfile = fresh;
            applyPositionConfigInternal();
            WindowManager wm = activeWindowManager != null ? activeWindowManager : windowManager;
            wm.updateViewLayout(containerView, layoutParams);
        } catch (Exception ignored) {}
    }

    public void hide() {
        if (!isAdded || containerView == null) return;
        try {
            progressHandler.removeCallbacks(progressUpdater);
            if (collapsedWave != null) collapsedWave.setPlaying(false);
            if (expandedWave != null) expandedWave.setPlaying(false);
            WindowManager wm = activeWindowManager != null ? activeWindowManager : windowManager;
            wm.removeView(containerView);
            activeWindowManager = null;
            isAdded = false;
            isExpanded = false;
            if (collapsedPill != null) collapsedPill.setVisibility(View.VISIBLE);
            if (expandedCard != null) expandedCard.setVisibility(View.GONE);
        } catch (Exception ignored) {
            isAdded = false;
            activeWindowManager = null;
        }
    }

    public void reattachWithCurrentMode() {
        if (!isAdded) return;
        hide();
        show();
    }

    public void dismiss() {
        this.isDismissed = true;
        hide();
    }

    public void resetDismissed() {
        this.isDismissed = false;
    }

    public boolean isDismissed() {
        return this.isDismissed;
    }

    public void update(Bitmap cover, String title, String artist, boolean playing, long positionMs, long durationMs) {
        if (title != null && !title.equals(this.currentTitle)) {
            // Auto restore when new song plays so user always gets the pill
            this.isDismissed = false;
            if (expandedLike != null) {
                expandedLike.setColorFilter(Color.parseColor("#CCCCCC"));
            }
        }

        this.currentCover = cover;
        if (title != null && !title.trim().isEmpty()) this.currentTitle = title;
        if (artist != null && !artist.trim().isEmpty()) this.currentArtist = artist;
        this.isPlaying = playing;
        if (positionMs >= 0) this.currentPositionMs = positionMs;
        if (durationMs > 0) this.currentDurationMs = durationMs;

        applyDataToViews();

        if (isPlaying && isExpanded) {
            progressHandler.removeCallbacks(progressUpdater);
            progressHandler.postDelayed(progressUpdater, 1000);
        } else {
            progressHandler.removeCallbacks(progressUpdater);
        }
    }

    public static void collapseStatusBarPanels(Context context) {
        if (context == null) return;
        try {
            Object sbservice = context.getSystemService("statusbar");
            if (sbservice != null) {
                Class<?> statusbarManager = Class.forName("android.app.StatusBarManager");
                Method collapse = statusbarManager.getMethod("collapsePanels");
                collapse.setAccessible(true);
                collapse.invoke(sbservice);
                return;
            }
        } catch (Exception ignored) {}

        try {
            Intent closeIntent = new Intent("android.intent.action.CLOSE_SYSTEM_DIALOGS");
            context.sendBroadcast(closeIntent);
        } catch (Exception ignored) {}
    }

    public void setExpanded(boolean expanded) {
        if (this.isExpanded == expanded) return;
        this.isExpanded = expanded;

        if (expanded) {
            collapseStatusBarPanels(context);
        }

        if (collapsedPill != null) {
            collapsedPill.animate().cancel();
            collapsedPill.setVisibility(expanded ? View.GONE : View.VISIBLE);
            if (!expanded) {
                collapsedPill.setAlpha(0.35f);
                collapsedPill.setScaleX(1.14f);
                collapsedPill.setScaleY(1.14f);
                collapsedPill.animate()
                        .alpha(1f)
                        .scaleX(1f)
                        .scaleY(1f)
                        .setDuration(210)
                        .setInterpolator(new DecelerateInterpolator(1.6f))
                        .start();
            }
        }
        if (expandedCard != null) {
            expandedCard.animate().cancel();
            expandedCard.setVisibility(expanded ? View.VISIBLE : View.GONE);
            if (expanded) {
                expandedCard.setAlpha(0.25f);
                expandedCard.setScaleX(0.84f);
                expandedCard.setScaleY(0.82f);
                expandedCard.animate()
                        .alpha(1f)
                        .scaleX(1f)
                        .scaleY(1f)
                        .setDuration(250)
                        .setInterpolator(new OvershootInterpolator(0.7f))
                        .start();
            }
        }

        applyPositionConfigInternal();
        applyDataToViews();

        if (isAdded && layoutParams != null) {
            try {
                WindowManager wm = activeWindowManager != null ? activeWindowManager : windowManager;
                wm.updateViewLayout(containerView, layoutParams);
            } catch (Exception ignored) {}
        }

        if (expanded && isPlaying) {
            progressHandler.removeCallbacks(progressUpdater);
            progressHandler.postDelayed(progressUpdater, 1000);
        } else {
            progressHandler.removeCallbacks(progressUpdater);
        }
    }

    private void applyDataToViews() {
        // Collapsed UI
        if (collapsedCover != null && currentCover != null) {
            collapsedCover.setImageBitmap(currentCover);
        }
        if (collapsedWave != null) {
            collapsedWave.setPlaying(isPlaying);
        }

        // Expanded UI (Full Luxury Card)
        if (expandedCover != null && currentCover != null) {
            expandedCover.setImageBitmap(currentCover);
        }
        if (expandedTitle != null && !currentTitle.equals(expandedTitle.getText().toString())) {
            expandedTitle.setText(currentTitle);
            expandedTitle.setSelected(true);
        }
        if (expandedArtist != null && !currentArtist.equals(expandedArtist.getText().toString())) {
            expandedArtist.setText(currentArtist);
        }
        if (expandedPlayPause != null) {
            expandedPlayPause.setImageResource(isPlaying ? R.drawable.ic_pause : R.drawable.ic_play);
        }
        if (expandedWave != null) {
            expandedWave.setPlaying(isPlaying);
        }

        updateProgressUI();
    }

    private void updateProgressUI() {
        if (isUserSeeking) return;
        if (expandedSeekBar != null && currentDurationMs > 0) {
            int progress = (int) ((currentPositionMs * 1000) / currentDurationMs);
            expandedSeekBar.setProgress(Math.max(0, Math.min(1000, progress)));
        }
        if (expandedTimeCurrent != null) {
            expandedTimeCurrent.setText(formatTime(currentPositionMs / 1000));
        }
        if (expandedTimeDuration != null) {
            long remaining = (currentDurationMs - currentPositionMs) / 1000;
            if (remaining < 0) remaining = 0;
            expandedTimeDuration.setText("-" + formatTime(remaining));
        }
    }

    private String formatTime(long seconds) {
        long m = seconds / 60;
        long s = seconds % 60;
        return String.format("%d:%02d", m, s);
    }

    private void buildViews() {
        containerView = new FrameLayout(context);

        // 1. COLLAPSED PILL (Authentic Apple Dynamic Island: Elongated Capsule with Cover on Left + Spacer + Waveform on Right)
        collapsedPill = buildCollapsedPill();
        collapsedPill.setVisibility(isExpanded ? View.GONE : View.VISIBLE);
        containerView.addView(collapsedPill);

        // 2. EXPANDED LUXURY CARD (Full controls, AMOLED seekbar, like button, collapse gestures)
        expandedCard = buildExpandedCard();
        expandedCard.setVisibility(isExpanded ? View.VISIBLE : View.GONE);
        containerView.addView(expandedCard);
    }

    private static float clamp(float val, float min, float max) {
        return Math.max(min, Math.min(max, val));
    }

    private static int clampInt(int val, int min, int max) {
        return Math.max(min, Math.min(max, val));
    }

    private int getStatusBarHeightPx() {
        int resId = context.getResources().getIdentifier("status_bar_height", "dimen", "android");
        if (resId > 0) {
            int h = context.getResources().getDimensionPixelSize(resId);
            if (h > 0) return h;
        }
        return dpToPx(28);
    }

    /**
     * Computes real physical screen dimensions (width/height in inches, diagonal inches, aspect ratio)
     * plus actual DisplayCutout geometry so the Dynamic Island pill looks balanced and 100% symmetrical
     * (never lopsided / "gede sebelah") on every Android phone from 5.5" compact to 6.9" tall displays.
     */
    private DisplayProfile computeDisplayProfile() {
        DisplayProfile p = new DisplayProfile();
        DisplayMetrics realMetrics = new DisplayMetrics();
        DisplayMetrics resMetrics = context.getResources().getDisplayMetrics();

        int realW = resMetrics != null ? resMetrics.widthPixels : dpToPx(360);
        int realH = resMetrics != null ? resMetrics.heightPixels : dpToPx(800);
        float xdpi = resMetrics != null && resMetrics.xdpi > 100f ? resMetrics.xdpi : (resMetrics != null ? resMetrics.densityDpi : 400f);
        float ydpi = resMetrics != null && resMetrics.ydpi > 100f ? resMetrics.ydpi : (resMetrics != null ? resMetrics.densityDpi : 400f);

        try {
            DisplayCutout cutout = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && windowManager != null) {
                WindowMetrics wm = windowManager.getCurrentWindowMetrics();
                Rect bounds = wm.getBounds();
                if (bounds.width() > 0 && bounds.height() > 0) {
                    realW = bounds.width();
                    realH = bounds.height();
                }
                WindowInsets insets = wm.getWindowInsets();
                cutout = insets != null ? insets.getDisplayCutout() : null;
            }
            if (windowManager != null) {
                Display d = windowManager.getDefaultDisplay();
                if (d != null) {
                    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
                        d.getRealMetrics(realMetrics);
                        if (realMetrics.widthPixels > 0 && realMetrics.heightPixels > 0) {
                            realW = realMetrics.widthPixels;
                            realH = realMetrics.heightPixels;
                        }
                        if (realMetrics.xdpi > 100f) xdpi = realMetrics.xdpi;
                        if (realMetrics.ydpi > 100f) ydpi = realMetrics.ydpi;
                    }
                    // On MIUI/HyperOS/ColorOS/OneUI, Service WindowMetrics insets can return null cutout;
                    // Display.getCutout() (API 29+) reliably exposes physical camera punch-hole coordinates!
                    if (cutout == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        cutout = d.getCutout();
                    }
                }
            }
            if (cutout != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                List<Rect> rects = cutout.getBoundingRects();
                if (rects != null) {
                    for (Rect r : rects) {
                        if (r == null || r.width() <= 0 || r.height() <= 0) continue;
                        // Inspect only top-edge camera punch-hole/notch near horizontal center
                        if (r.top <= dpToPx(24) && r.width() < realW * 0.45f) {
                            int screenCenter = realW / 2;
                            int cutoutCenter = (r.left + r.right) / 2;
                            int deltaFromCenter = cutoutCenter - screenCenter;
                            if (Math.abs(deltaFromCenter) <= realW * 0.14f) {
                                p.cutoutWidthPx = r.width();
                                p.cutoutHeightPx = r.height();
                                p.cutoutTopPx = r.top;
                                // Tiny hardware tolerance alignment so lens sits centered inside pill
                                int maxNudge = dpToPx(8);
                                p.cutoutCenterOffsetPx = clampInt(deltaFromCenter, -maxNudge, maxNudge);
                                break;
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {}

        p.realWidthPx = realW;
        p.realHeightPx = realH;
        p.shortSidePx = Math.min(realW, realH);
        int longSidePx = Math.max(realW, realH);

        // Guard against vendor ROMs reporting bogus xdpi/ydpi (e.g. 160 on a 440dpi OLED)
        float fallbackDpi = resMetrics != null && resMetrics.densityDpi > 120 ? resMetrics.densityDpi : 400f;
        float safeXdpi = (xdpi >= 160f && xdpi <= 800f) ? xdpi : fallbackDpi;
        float safeYdpi = (ydpi >= 160f && ydpi <= 800f) ? ydpi : fallbackDpi;

        p.widthInches = clamp(p.shortSidePx / safeXdpi, 2.15f, 3.85f);
        p.heightInches = clamp(longSidePx / safeYdpi, 4.30f, 7.60f);
        p.diagonalInches = (float) Math.hypot(p.widthInches, p.heightInches);
        p.aspectRatio = longSidePx / (float) Math.max(1, p.shortSidePx);

        // Normalized physical & aspect-ratio scale factors centered around a typical 6.45" 20:9 smartphone
        p.inchScale = clamp(p.diagonalInches / 6.45f, 0.86f, 1.12f);
        p.ratioScale = clamp(p.aspectRatio / 2.12f, 0.92f, 1.07f);
        p.statusBarHeightPx = getStatusBarHeightPx();

        // 1. Pill Height: proportionally wraps the physical camera cutout or centers neatly in status bar
        int minPillH = Math.round(dpToPx(28) * p.inchScale);
        int maxPillH = Math.round(dpToPx(37) * p.inchScale);
        if (p.cutoutHeightPx > 0) {
            int verticalWrap = Math.max(dpToPx(5), Math.round(p.cutoutHeightPx * 0.24f));
            p.pillHeightPx = clampInt(p.cutoutHeightPx + verticalWrap, minPillH, maxPillH);
            p.pillTopYPx = Math.max(dpToPx(2), p.cutoutTopPx - Math.max(0, (p.pillHeightPx - p.cutoutHeightPx) / 2));
        } else {
            int targetFromStatus = Math.round(p.statusBarHeightPx * 0.78f * p.ratioScale);
            p.pillHeightPx = clampInt(targetFromStatus, minPillH, maxPillH);
            p.pillTopYPx = Math.max(dpToPx(4), (p.statusBarHeightPx - p.pillHeightPx) / 2);
        }

        // 2. Optical Left-Right Symmetry: Left Cover Slot == Right Waveform Slot (same width & padding!)
        p.pillPadHorizPx = Math.max(dpToPx(7), Math.round(p.pillHeightPx * 0.25f));
        p.pillSideSlotPx = Math.max(dpToPx(18), Math.round(p.pillHeightPx * 0.64f));

        // 3. Pill Width: adapts smoothly to phone physical width (inches), aspect ratio & camera cutout width
        //    so it never crowds left clock / right battery icons on narrow phones OR looks stubby on 6.8" screens.
        float widthFraction = clamp(0.415f + (p.widthInches - 2.45f) * 0.055f, 0.405f, 0.475f);
        if (p.aspectRatio >= 2.20f) {
            // Very tall/narrow 20.5:9 or 21:9 phones get a slightly sleeker width fraction
            widthFraction -= 0.018f;
        } else if (p.aspectRatio <= 1.85f) {
            // Wider 16:9 / 18:9 phones keep a clean compact silhouette
            widthFraction -= 0.025f;
        }
        int targetPillW = Math.round(p.shortSidePx * widthFraction);
        int minCenterVoid = Math.max(dpToPx(44), p.cutoutWidthPx + dpToPx(18));
        int minWidthForSymmetry = (p.pillPadHorizPx * 2) + (p.pillSideSlotPx * 2) + minCenterVoid;
        int maxAllowedW = Math.min(Math.round(dpToPx(204) * p.inchScale), Math.round(p.shortSidePx * 0.52f));
        int minAllowedW = Math.max(Math.round(dpToPx(148) * p.inchScale), minWidthForSymmetry);
        p.pillWidthPx = clampInt(targetPillW, Math.min(minAllowedW, maxAllowedW), maxAllowedW);

        // 4. Expanded Card Width: proportional across compact 5.8" to large 6.9" devices
        int targetCardW = Math.round(p.shortSidePx * 0.91f);
        p.expandedCardWidthPx = clampInt(
                targetCardW,
                Math.round(dpToPx(284) * p.inchScale),
                Math.min(Math.round(dpToPx(356) * p.inchScale), p.shortSidePx - dpToPx(20))
        );

        return p;
    }

    private LinearLayout buildCollapsedPill() {
        DisplayProfile profile = currentProfile != null ? currentProfile : computeDisplayProfile();

        LinearLayout pill = new LinearLayout(context);
        pill.setOrientation(LinearLayout.HORIZONTAL);
        pill.setGravity(Gravity.CENTER_VERTICAL);

        int pillWidth = profile.pillWidthPx;
        int pillHeight = profile.pillHeightPx;
        LinearLayout.LayoutParams pillParams = new LinearLayout.LayoutParams(pillWidth, pillHeight);
        pill.setLayoutParams(pillParams);

        int padHoriz = profile.pillPadHorizPx;
        int padVert = Math.max(dpToPx(3), (pillHeight - profile.pillSideSlotPx) / 2);
        pill.setPadding(padHoriz, padVert, padHoriz, padVert);

        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.BLACK);
        bg.setCornerRadius(pillHeight / 2f);
        bg.setStroke(dpToPx(1), Color.parseColor("#30FFFFFF"));
        pill.setBackground(bg);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            pill.setElevation(dpToPx(14));
        }

        // LEFT SLOT (Exact same width as Right Slot -> 100% optical symmetry, zero "gede sebelah"!)
        int sideSlot = profile.pillSideSlotPx;
        FrameLayout leftSlot = new FrameLayout(context);
        leftSlot.setLayoutParams(new LinearLayout.LayoutParams(sideSlot, sideSlot));
        leftSlot.setClickable(false);
        leftSlot.setFocusable(false);

        collapsedCover = new ImageView(context);
        FrameLayout.LayoutParams coverParams = new FrameLayout.LayoutParams(sideSlot, sideSlot, Gravity.CENTER);
        collapsedCover.setLayoutParams(coverParams);
        collapsedCover.setScaleType(ImageView.ScaleType.CENTER_CROP);
        GradientDrawable coverBg = new GradientDrawable();
        coverBg.setColor(Color.parseColor("#1a1a1a"));
        coverBg.setCornerRadius(Math.max(dpToPx(5), sideSlot * 0.30f));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            collapsedCover.setClipToOutline(true);
        }
        collapsedCover.setBackground(coverBg);
        if (currentCover != null) collapsedCover.setImageBitmap(currentCover);
        collapsedCover.setClickable(false);
        collapsedCover.setFocusable(false);
        leftSlot.addView(collapsedCover);
        pill.addView(leftSlot);

        // CENTER VOID SPACER (Dead-center around camera punch-hole)
        View spacer = new View(context);
        LinearLayout.LayoutParams spacerParams = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1.0f);
        spacer.setLayoutParams(spacerParams);
        spacer.setClickable(false);
        spacer.setFocusable(false);
        pill.addView(spacer);

        // RIGHT SLOT (Exact same width = sideSlot as Left Cover Slot so left & right feel perfectly balanced!)
        FrameLayout rightSlot = new FrameLayout(context);
        rightSlot.setLayoutParams(new LinearLayout.LayoutParams(sideSlot, sideSlot));
        rightSlot.setClickable(false);
        rightSlot.setFocusable(false);

        collapsedWave = new WaveformView(context, Color.parseColor("#F59E0B"), 5);
        int waveHeight = Math.max(dpToPx(12), Math.round(sideSlot * 0.72f));
        FrameLayout.LayoutParams waveParams = new FrameLayout.LayoutParams(sideSlot, waveHeight, Gravity.CENTER);
        collapsedWave.setLayoutParams(waveParams);
        collapsedWave.setClickable(false);
        collapsedWave.setFocusable(false);
        rightSlot.addView(collapsedWave);
        pill.addView(rightSlot);

        pill.setClickable(true);
        pill.setFocusable(false);

        pill.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                setExpanded(true);
            }
        });

        // Tap -> expand | Swipe Left -> Next | Swipe Right -> Prev | Long Press -> Open App
        pill.setOnTouchListener(new View.OnTouchListener() {
            private float downX = 0;
            private float downY = 0;
            private long downTime = 0;

            @Override
            public boolean onTouch(View v, MotionEvent event) {
                switch (event.getAction()) {
                    case MotionEvent.ACTION_DOWN:
                        downX = event.getRawX();
                        downY = event.getRawY();
                        downTime = System.currentTimeMillis();
                        return true;

                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        float dx = event.getRawX() - downX;
                        float dy = event.getRawY() - downY;
                        long elapsed = System.currentTimeMillis() - downTime;

                        if (Math.abs(dx) > dpToPx(42) && Math.abs(dx) > Math.abs(dy) * 1.4f) {
                            sendAction(dx < 0 ? BackgroundAudioService.ACTION_NEXT : BackgroundAudioService.ACTION_PREV);
                            return true;
                        }
                        if (elapsed >= 550 && Math.abs(dx) < dpToPx(24) && Math.abs(dy) < dpToPx(24)) {
                            openApp();
                            return true;
                        }
                        if (elapsed < 550 && Math.abs(dx) < dpToPx(30) && Math.abs(dy) < dpToPx(30)) {
                            v.performClick();
                            return true;
                        }
                        return true;
                }
                return false;
            }
        });

        return pill;
    }

    private void styleAmoledSeekBar(SeekBar seekBar) {
        try {
            GradientDrawable bgTrack = new GradientDrawable();
            bgTrack.setShape(GradientDrawable.RECTANGLE);
            bgTrack.setColor(Color.parseColor("#2EFFFFFF"));
            bgTrack.setCornerRadius(dpToPx(3));
            bgTrack.setSize(-1, dpToPx(4));

            GradientDrawable progressFill = new GradientDrawable();
            progressFill.setShape(GradientDrawable.RECTANGLE);
            progressFill.setColor(Color.WHITE);
            progressFill.setCornerRadius(dpToPx(3));
            progressFill.setSize(-1, dpToPx(4));

            ClipDrawable progressClip = new ClipDrawable(progressFill, Gravity.START, ClipDrawable.HORIZONTAL);
            LayerDrawable layers = new LayerDrawable(new Drawable[]{bgTrack, progressClip});
            layers.setId(0, android.R.id.background);
            layers.setId(1, android.R.id.progress);
            seekBar.setProgressDrawable(layers);

            GradientDrawable thumb = new GradientDrawable();
            thumb.setShape(GradientDrawable.OVAL);
            thumb.setColor(Color.WHITE);
            thumb.setSize(dpToPx(12), dpToPx(12));
            seekBar.setThumb(thumb);
            seekBar.setThumbOffset(dpToPx(6));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                seekBar.setSplitTrack(false);
            }
        } catch (Exception ignored) {}
    }

    private LinearLayout buildExpandedCard() {
        DisplayProfile profile = currentProfile != null ? currentProfile : computeDisplayProfile();

        LinearLayout card = new LinearLayout(context);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);

        int padH = Math.round(dpToPx(17) * profile.inchScale);
        card.setPadding(padH, Math.round(dpToPx(15) * profile.inchScale), padH, Math.round(dpToPx(12) * profile.inchScale));

        // Responsive card width derived from physical screen profile
        int cardWidth = profile.expandedCardWidthPx;
        LinearLayout.LayoutParams cardParams = new LinearLayout.LayoutParams(cardWidth, ViewGroup.LayoutParams.WRAP_CONTENT);
        card.setLayoutParams(cardParams);

        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.BLACK);
        final int cardRadius = Math.round(dpToPx(34) * profile.inchScale);
        bg.setCornerRadius(cardRadius);
        bg.setStroke(dpToPx(1), Color.parseColor("#33FFFFFF"));
        card.setBackground(bg);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            card.setElevation(dpToPx(24));
            card.setOutlineProvider(new ViewOutlineProvider() {
                @Override
                public void getOutline(View view, Outline outline) {
                    outline.setRoundRect(0, 0, view.getWidth(), view.getHeight(), cardRadius);
                }
            });
            card.setClipToOutline(true);
        }

        // ROW 1: Top Row (Cover + Title/Artist + Waveform + Collapse '✕' Button)
        LinearLayout topRow = new LinearLayout(context);
        topRow.setOrientation(LinearLayout.HORIZONTAL);
        topRow.setGravity(Gravity.CENTER_VERTICAL);
        topRow.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // Album cover (52x52dp rounded 14dp)
        int coverSize = dpToPx(52);
        expandedCover = new ImageView(context);
        LinearLayout.LayoutParams coverParams = new LinearLayout.LayoutParams(coverSize, coverSize);
        coverParams.rightMargin = dpToPx(12);
        expandedCover.setLayoutParams(coverParams);
        expandedCover.setScaleType(ImageView.ScaleType.CENTER_CROP);
        GradientDrawable coverBg = new GradientDrawable();
        coverBg.setColor(Color.parseColor("#181818"));
        coverBg.setCornerRadius(dpToPx(14));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            expandedCover.setClipToOutline(true);
        }
        expandedCover.setBackground(coverBg);
        if (currentCover != null) expandedCover.setImageBitmap(currentCover);
        expandedCover.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                openApp();
            }
        });
        topRow.addView(expandedCover);

        // Title and Artist Column
        LinearLayout infoCol = new LinearLayout(context);
        infoCol.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams infoParams = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1.0f);
        infoParams.rightMargin = dpToPx(8);
        infoCol.setLayoutParams(infoParams);
        infoCol.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                openApp();
            }
        });

        expandedTitle = new TextView(context);
        expandedTitle.setText(currentTitle);
        expandedTitle.setTextColor(Color.WHITE);
        expandedTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        expandedTitle.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        expandedTitle.setSingleLine(true);
        expandedTitle.setEllipsize(android.text.TextUtils.TruncateAt.MARQUEE);
        expandedTitle.setMarqueeRepeatLimit(-1);
        expandedTitle.setSelected(true);
        infoCol.addView(expandedTitle);

        expandedArtist = new TextView(context);
        expandedArtist.setText(currentArtist);
        expandedArtist.setTextColor(Color.parseColor("#A3A3A3"));
        expandedArtist.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        expandedArtist.setSingleLine(true);
        expandedArtist.setEllipsize(android.text.TextUtils.TruncateAt.END);
        expandedArtist.setPadding(0, dpToPx(2), 0, 0);
        infoCol.addView(expandedArtist);

        topRow.addView(infoCol);

        // Live Waveform Visualizer
        expandedWave = new WaveformView(context, Color.parseColor("#F59E0B"));
        LinearLayout.LayoutParams waveParams = new LinearLayout.LayoutParams(dpToPx(38), dpToPx(18));
        waveParams.rightMargin = dpToPx(6);
        expandedWave.setLayoutParams(waveParams);
        topRow.addView(expandedWave);

        // Collapse Button (Circular subtle AMOLED pill button)
        expandedCloseBtn = new ImageView(context);
        LinearLayout.LayoutParams closeParams = new LinearLayout.LayoutParams(dpToPx(28), dpToPx(28));
        expandedCloseBtn.setLayoutParams(closeParams);
        expandedCloseBtn.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        expandedCloseBtn.setImageResource(android.R.drawable.ic_menu_close_clear_cancel);
        expandedCloseBtn.setColorFilter(Color.parseColor("#A3A3A3"));
        expandedCloseBtn.setPadding(dpToPx(5), dpToPx(5), dpToPx(5), dpToPx(5));
        GradientDrawable closeBg = new GradientDrawable();
        closeBg.setShape(GradientDrawable.OVAL);
        closeBg.setColor(Color.parseColor("#1FFFFFFF"));
        expandedCloseBtn.setBackground(closeBg);
        expandedCloseBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                setExpanded(false);
            }
        });
        topRow.addView(expandedCloseBtn);

        card.addView(topRow);

        // ROW 2: Sleek White AMOLED Seekbar
        expandedSeekBar = new SeekBar(context);
        LinearLayout.LayoutParams seekParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dpToPx(26));
        seekParams.topMargin = dpToPx(10);
        seekParams.bottomMargin = dpToPx(0);
        expandedSeekBar.setLayoutParams(seekParams);
        expandedSeekBar.setMax(1000);
        expandedSeekBar.setPadding(dpToPx(6), dpToPx(6), dpToPx(6), dpToPx(6));
        styleAmoledSeekBar(expandedSeekBar);
        expandedSeekBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar seekBar, int progress, boolean fromUser) {
                if (fromUser && currentDurationMs > 0) {
                    long targetPos = (progress * currentDurationMs) / 1000;
                    if (expandedTimeCurrent != null) {
                        expandedTimeCurrent.setText(formatTime(targetPos / 1000));
                    }
                    if (expandedTimeDuration != null) {
                        long rem = (currentDurationMs - targetPos) / 1000;
                        if (rem < 0) rem = 0;
                        expandedTimeDuration.setText("-" + formatTime(rem));
                    }
                }
            }

            @Override
            public void onStartTrackingTouch(SeekBar seekBar) {
                isUserSeeking = true;
            }

            @Override
            public void onStopTrackingTouch(SeekBar seekBar) {
                isUserSeeking = false;
                if (currentDurationMs > 0) {
                    long targetPos = (seekBar.getProgress() * currentDurationMs) / 1000;
                    currentPositionMs = targetPos;
                    Intent seekIntent = new Intent(context, BackgroundAudioService.class);
                    seekIntent.setAction(BackgroundAudioService.ACTION_SEEK);
                    seekIntent.putExtra(BackgroundAudioService.EXTRA_POSITION, (int) targetPos);
                    context.startService(seekIntent);
                }
            }
        });
        card.addView(expandedSeekBar);

        // Timestamps (1:06 ... -3:26)
        LinearLayout timeRow = new LinearLayout(context);
        timeRow.setOrientation(LinearLayout.HORIZONTAL);
        timeRow.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        timeRow.setPadding(dpToPx(4), 0, dpToPx(4), 0);

        expandedTimeCurrent = new TextView(context);
        expandedTimeCurrent.setText("0:00");
        expandedTimeCurrent.setTextColor(Color.parseColor("#8C8C8C"));
        expandedTimeCurrent.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        expandedTimeCurrent.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1.0f));
        timeRow.addView(expandedTimeCurrent);

        expandedTimeDuration = new TextView(context);
        expandedTimeDuration.setText("-0:00");
        expandedTimeDuration.setTextColor(Color.parseColor("#8C8C8C"));
        expandedTimeDuration.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        expandedTimeDuration.setGravity(Gravity.END);
        expandedTimeDuration.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1.0f));
        timeRow.addView(expandedTimeDuration);

        card.addView(timeRow);

        // ROW 3: Crisp Vector Controls (Heart  |<<   [Play/Pause]   >>|  Spacer)
        LinearLayout controlsRow = new LinearLayout(context);
        controlsRow.setOrientation(LinearLayout.HORIZONTAL);
        controlsRow.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams controlsParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        controlsParams.topMargin = dpToPx(10);
        controlsRow.setLayoutParams(controlsParams);

        // Like Button
        expandedLike = new ImageView(context);
        LinearLayout.LayoutParams likeParams = new LinearLayout.LayoutParams(dpToPx(34), dpToPx(34));
        likeParams.rightMargin = dpToPx(18);
        expandedLike.setLayoutParams(likeParams);
        expandedLike.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        expandedLike.setPadding(dpToPx(6), dpToPx(6), dpToPx(6), dpToPx(6));
        expandedLike.setImageResource(R.drawable.ic_heart);
        expandedLike.setColorFilter(Color.parseColor("#CCCCCC"));
        expandedLike.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                sendAction(BackgroundAudioService.ACTION_LIKE);
                expandedLike.setColorFilter(Color.parseColor("#1ED760"));
            }
        });
        controlsRow.addView(expandedLike);

        // Previous
        expandedPrev = new ImageView(context);
        LinearLayout.LayoutParams prevParams = new LinearLayout.LayoutParams(dpToPx(38), dpToPx(38));
        prevParams.rightMargin = dpToPx(22);
        expandedPrev.setLayoutParams(prevParams);
        expandedPrev.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        expandedPrev.setPadding(dpToPx(6), dpToPx(6), dpToPx(6), dpToPx(6));
        expandedPrev.setImageResource(R.drawable.ic_prev);
        expandedPrev.setColorFilter(Color.WHITE);
        expandedPrev.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                sendAction(BackgroundAudioService.ACTION_PREV);
            }
        });
        controlsRow.addView(expandedPrev);

        // Play/Pause (Crisp pure white circular pill with black vector glyph)
        expandedPlayPause = new ImageView(context);
        LinearLayout.LayoutParams ppParams = new LinearLayout.LayoutParams(dpToPx(46), dpToPx(46));
        expandedPlayPause.setLayoutParams(ppParams);
        expandedPlayPause.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        expandedPlayPause.setPadding(dpToPx(11), dpToPx(11), dpToPx(11), dpToPx(11));
        GradientDrawable ppBg = new GradientDrawable();
        ppBg.setShape(GradientDrawable.OVAL);
        ppBg.setColor(Color.WHITE);
        expandedPlayPause.setBackground(ppBg);
        expandedPlayPause.setImageResource(isPlaying ? R.drawable.ic_pause : R.drawable.ic_play);
        expandedPlayPause.setColorFilter(Color.BLACK);
        expandedPlayPause.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                sendAction(isPlaying ? BackgroundAudioService.ACTION_PAUSE : BackgroundAudioService.ACTION_RESUME);
            }
        });
        controlsRow.addView(expandedPlayPause);

        // Next
        expandedNext = new ImageView(context);
        LinearLayout.LayoutParams nextBtnParams = new LinearLayout.LayoutParams(dpToPx(38), dpToPx(38));
        nextBtnParams.leftMargin = dpToPx(22);
        expandedNext.setLayoutParams(nextBtnParams);
        expandedNext.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        expandedNext.setPadding(dpToPx(6), dpToPx(6), dpToPx(6), dpToPx(6));
        expandedNext.setImageResource(R.drawable.ic_next);
        expandedNext.setColorFilter(Color.WHITE);
        expandedNext.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                sendAction(BackgroundAudioService.ACTION_NEXT);
            }
        });
        controlsRow.addView(expandedNext);

        // Balance spacer on right to keep Play/Pause dead-center
        View rightSpacer = new View(context);
        LinearLayout.LayoutParams rsParams = new LinearLayout.LayoutParams(dpToPx(34), dpToPx(34));
        rsParams.leftMargin = dpToPx(18);
        rightSpacer.setLayoutParams(rsParams);
        controlsRow.addView(rightSpacer);

        card.addView(controlsRow);

        // BOTTOM HANDLE / COLLAPSE BAR
        View bottomHandle = new View(context);
        LinearLayout.LayoutParams handleParams = new LinearLayout.LayoutParams(dpToPx(64), dpToPx(4));
        handleParams.topMargin = dpToPx(12);
        handleParams.bottomMargin = dpToPx(2);
        bottomHandle.setLayoutParams(handleParams);
        GradientDrawable handleBg = new GradientDrawable();
        handleBg.setColor(Color.parseColor("#4DFFFFFF"));
        handleBg.setCornerRadius(dpToPx(2));
        bottomHandle.setBackground(handleBg);
        bottomHandle.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                setExpanded(false);
            }
        });
        card.addView(bottomHandle);

        // Swipe UP or Tap on empty card background -> collapse cleanly to pill
        card.setOnTouchListener(new View.OnTouchListener() {
            private float touchDownY = 0;
            private float touchDownX = 0;
            private long touchDownTime = 0;

            @Override
            public boolean onTouch(View v, MotionEvent event) {
                switch (event.getAction()) {
                    case MotionEvent.ACTION_DOWN:
                        touchDownY = event.getRawY();
                        touchDownX = event.getRawX();
                        touchDownTime = System.currentTimeMillis();
                        return true;

                    case MotionEvent.ACTION_UP:
                        float diffY = event.getRawY() - touchDownY;
                        float diffX = event.getRawX() - touchDownX;
                        long duration = System.currentTimeMillis() - touchDownTime;

                        if (diffY < -dpToPx(30)) {
                            setExpanded(false);
                            return true;
                        }
                        if (duration < 300 && Math.abs(diffX) < dpToPx(15) && Math.abs(diffY) < dpToPx(15)) {
                            setExpanded(false);
                            return true;
                        }
                        return true;
                }
                return false;
            }
        });

        return card;
    }

    private void sendAction(String action) {
        try {
            Intent intent = new Intent(context, BackgroundAudioService.class);
            intent.setAction(action);
            context.startService(intent);
        } catch (Exception ignored) {}
    }

    private void openApp() {
        try {
            Intent appIntent = new Intent(context, MainActivity.class);
            appIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            context.startActivity(appIntent);
        } catch (Exception ignored) {}
    }

    private int dpToPx(int dp) {
        return (int) TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                dp,
                context.getResources().getDisplayMetrics()
        );
    }

    // --- Dynamic Music Waveform Visualizer View ---
    public static class WaveformView extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final int barCount;
        private final float[] currentHeights;
        private final float[] targetHeights;
        private final java.util.Random random = new java.util.Random();
        private final Handler animHandler = new Handler(Looper.getMainLooper());
        private boolean isPlaying = false;
        private int tickCount = 0;

        private final Runnable animRunnable = new Runnable() {
            @Override
            public void run() {
                if (!isPlaying) {
                    boolean stillDecaying = false;
                    for (int i = 0; i < barCount; i++) {
                        if (currentHeights[i] > 0.18f) {
                            currentHeights[i] -= 0.04f;
                            stillDecaying = true;
                        } else {
                            currentHeights[i] = 0.18f;
                        }
                    }
                    invalidate();
                    if (stillDecaying) {
                        animHandler.postDelayed(this, 30);
                    }
                    return;
                }

                tickCount++;
                if (tickCount % 2 == 0) {
                    int centerIdx = barCount / 2;
                    for (int i = 0; i < barCount; i++) {
                        boolean isCenterBand = Math.abs(i - centerIdx) <= 1;
                        float min = isCenterBand ? 0.45f : 0.25f;
                        float max = isCenterBand ? 1.0f : 0.78f;
                        targetHeights[i] = min + (random.nextFloat() * (max - min));
                    }
                }

                for (int i = 0; i < barCount; i++) {
                    currentHeights[i] += (targetHeights[i] - currentHeights[i]) * 0.4f;
                }

                invalidate();
                animHandler.postDelayed(this, 35); // ~30 fps buttery smooth visualizer
            }
        };

        public WaveformView(Context context, int waveColor) {
            this(context, waveColor, 7);
        }

        public WaveformView(Context context, int waveColor, int bars) {
            super(context);
            this.barCount = Math.max(3, Math.min(9, bars));
            this.currentHeights = new float[this.barCount];
            this.targetHeights = new float[this.barCount];
            paint.setColor(waveColor);
            paint.setStyle(Paint.Style.FILL);
            for (int i = 0; i < this.barCount; i++) {
                currentHeights[i] = 0.2f;
                targetHeights[i] = 0.2f;
            }
        }

        public void setPlaying(boolean isPlaying) {
            this.isPlaying = isPlaying;
            animHandler.removeCallbacks(animRunnable);
            animHandler.post(animRunnable);
        }

        @Override
        protected void onDetachedFromWindow() {
            super.onDetachedFromWindow();
            animHandler.removeCallbacks(animRunnable);
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            int w = getWidth();
            int h = getHeight();
            if (w == 0 || h == 0) return;

            // Proportionally fit bars inside the exact slot width so right waveform matches left cover width 1:1
            float desiredBarW = dpToPx(2.6f);
            float desiredGap = dpToPx(2.1f);
            float desiredTotalW = (barCount * desiredBarW) + ((barCount - 1) * desiredGap);
            float fitScale = desiredTotalW > w ? (w / desiredTotalW) : 1.0f;
            float barW = Math.max(1.5f, desiredBarW * fitScale);
            float gap = Math.max(1.2f, desiredGap * fitScale);
            float totalW = (barCount * barW) + ((barCount - 1) * gap);
            float startX = (w - totalW) / 2f;

            for (int i = 0; i < barCount; i++) {
                float barH = Math.max(barW, h * currentHeights[i]);
                float left = startX + (i * (barW + gap));
                float top = (h - barH) / 2f;
                float right = left + barW;
                float bottom = top + barH;
                canvas.drawRoundRect(left, top, right, bottom, barW / 2f, barW / 2f, paint);
            }
        }

        private float dpToPx(float dp) {
            return TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, dp, getResources().getDisplayMetrics());
        }
    }
}
