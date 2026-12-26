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
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.view.WindowManager;
import android.view.animation.DecelerateInterpolator;
import android.view.animation.OvershootInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;
import java.lang.reflect.Method;

public class DynamicIslandOverlay {

    private final Context context;
    private final WindowManager windowManager;
    private WindowManager activeWindowManager;
    private final SharedPreferences prefs;

    private FrameLayout containerView;
    private LinearLayout collapsedPill;
    private LinearLayout expandedCard;

    // Collapsed components (Apple-style elongated capsule: Cover on Left + Spacer + Waveform on Right)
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
            if (containerView == null) {
                buildViews();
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

        String position = prefs.getString("overlay_position", "center");
        int offsetYExtra = prefs.getInt("overlay_offset_y", 0);

        // Position high in the status bar / camera punch-hole zone like iOS Dynamic Island
        int safeTopY = dpToPx(6) + offsetYExtra;

        if (isExpanded) {
            // Always center expanded luxury card horizontally so it never clips off narrow/wide screens
            layoutParams.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
            layoutParams.x = 0;
        } else if ("left".equals(position)) {
            layoutParams.gravity = Gravity.TOP | Gravity.START;
            layoutParams.x = dpToPx(14);
        } else if ("right".equals(position)) {
            layoutParams.gravity = Gravity.TOP | Gravity.END;
            layoutParams.x = dpToPx(14);
        } else {
            layoutParams.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
            layoutParams.x = 0;
        }
        layoutParams.y = safeTopY;
    }

    public void applyPositionConfig() {
        if (layoutParams == null || containerView == null || !isAdded) return;
        try {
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

    private int getScreenWidthPx() {
        DisplayMetrics dm = context.getResources().getDisplayMetrics();
        return dm != null ? dm.widthPixels : dpToPx(360);
    }

    private LinearLayout buildCollapsedPill() {
        LinearLayout pill = new LinearLayout(context);
        pill.setOrientation(LinearLayout.HORIZONTAL);
        pill.setGravity(Gravity.CENTER_VERTICAL);

        // Adaptive slim iOS Dynamic Island proportions across narrow and wide Android displays
        int screenW = getScreenWidthPx();
        int pillWidth = Math.max(dpToPx(176), Math.min(dpToPx(206), (int) (screenW * 0.54f)));
        int pillHeight = dpToPx(36);
        LinearLayout.LayoutParams pillParams = new LinearLayout.LayoutParams(pillWidth, pillHeight);
        pill.setLayoutParams(pillParams);

        int padHoriz = dpToPx(10);
        int padVert = dpToPx(5);
        pill.setPadding(padHoriz, padVert, padHoriz, padVert);

        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.BLACK);
        bg.setCornerRadius(dpToPx(18));
        bg.setStroke(dpToPx(1), Color.parseColor("#30FFFFFF"));
        pill.setBackground(bg);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            pill.setElevation(dpToPx(14));
        }

        // Cover on Left (24dp x 24dp, rounded 7dp)
        int coverSize = dpToPx(24);
        collapsedCover = new ImageView(context);
        LinearLayout.LayoutParams coverParams = new LinearLayout.LayoutParams(coverSize, coverSize);
        collapsedCover.setLayoutParams(coverParams);
        collapsedCover.setScaleType(ImageView.ScaleType.CENTER_CROP);
        GradientDrawable coverBg = new GradientDrawable();
        coverBg.setColor(Color.parseColor("#1a1a1a"));
        coverBg.setCornerRadius(dpToPx(7));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            collapsedCover.setClipToOutline(true);
        }
        collapsedCover.setBackground(coverBg);
        if (currentCover != null) collapsedCover.setImageBitmap(currentCover);
        pill.addView(collapsedCover);

        // Center Void Spacer (Creates authentic Apple Dynamic Island elongated silhouette around camera cutout)
        View spacer = new View(context);
        LinearLayout.LayoutParams spacerParams = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1.0f);
        spacer.setLayoutParams(spacerParams);
        spacer.setClickable(false);
        spacer.setFocusable(false);
        pill.addView(spacer);

        // Live Dancing Waveform on Right (Crisp Warm White/Amber)
        collapsedWave = new WaveformView(context, Color.parseColor("#F59E0B"));
        LinearLayout.LayoutParams waveParams = new LinearLayout.LayoutParams(dpToPx(34), dpToPx(16));
        collapsedWave.setLayoutParams(waveParams);
        collapsedWave.setClickable(false);
        collapsedWave.setFocusable(false);
        pill.addView(collapsedWave);

        collapsedCover.setClickable(false);
        collapsedCover.setFocusable(false);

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
        LinearLayout card = new LinearLayout(context);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);

        int padH = dpToPx(18);
        card.setPadding(padH, dpToPx(16), padH, dpToPx(12));

        // Responsive card width: fits cleanly on compact and large Android displays
        int cardWidth = Math.max(dpToPx(296), Math.min(dpToPx(352), getScreenWidthPx() - dpToPx(24)));
        LinearLayout.LayoutParams cardParams = new LinearLayout.LayoutParams(cardWidth, ViewGroup.LayoutParams.WRAP_CONTENT);
        card.setLayoutParams(cardParams);

        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.BLACK);
        final int cardRadius = dpToPx(36);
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
        private final int barCount = 7;
        private final float[] currentHeights = new float[barCount];
        private final float[] targetHeights = new float[barCount];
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
                    for (int i = 0; i < barCount; i++) {
                        float min = (i >= 2 && i <= 4) ? 0.45f : 0.25f;
                        float max = (i >= 2 && i <= 4) ? 1.0f : 0.8f;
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
            super(context);
            paint.setColor(waveColor);
            paint.setStyle(Paint.Style.FILL);
            for (int i = 0; i < barCount; i++) {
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

            float barW = dpToPx(3.0f);
            float gap = dpToPx(2.5f);
            float totalW = (barCount * barW) + ((barCount - 1) * gap);
            float startX = (w - totalW) / 2f;

            for (int i = 0; i < barCount; i++) {
                float barH = Math.max(dpToPx(3), h * currentHeights[i]);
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
