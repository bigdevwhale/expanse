package ru.prostor.quick;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.*;
import android.text.*;

public class QuickNote extends Activity {
    private SharedPreferences prefs;
    private EditText text, url;
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getPreferences(MODE_PRIVATE);
        int p = (int)(getResources().getDisplayMetrics().density * 24);
        LinearLayout form = new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        form.setPadding(p, 2*p, p, 2*p);
        form.setBackgroundColor(Color.rgb(246,241,227));
        TextView title = new TextView(this);
        title.setText("Простор");
        title.setTextSize(34);
        title.setTextColor(Color.rgb(38,56,47));
        form.addView(title);
        text = new EditText(this);
        text.setHint("Что запомнить?");
        text.setMinLines(4);
        text.setGravity(Gravity.TOP);
        text.setText(prefs.getString("draft",""));
        form.addView(text);
        url = new EditText(this);
        url.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        url.setHint("Адрес Простора в вашей сети");
        url.setText(prefs.getString("app",""));
        form.addView(url);
        Button send = new Button(this);
        send.setText("Открыть в Просторе");
        send.setOnClickListener(v -> {
            Uri where = Uri.parse(url.getText().toString().trim());
            if (where.getHost()==null || !("http".equals(where.getScheme()) || "https".equals(where.getScheme()))) {
                url.setError("Укажите полный адрес своей доски, включая http или https");
                return;
            }
            String note = text.getText().toString();
            Uri target = where.buildUpon().encodedFragment("note=" + Uri.encode(note)).build();
            startActivity(new Intent(Intent.ACTION_VIEW,target));
        });
        form.addView(send);
        TextView tip = new TextView(this);
        tip.setText("Введите адрес своего сервера один раз. В браузере выберите доску и нажмите «Сохранить». Черновик остаётся на телефоне до очистки.");
        form.addView(tip);
        Button clear = new Button(this);
        clear.setText("Очистить черновик");
        clear.setOnClickListener(v -> text.setText(""));
        form.addView(clear);
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.addView(form);
        setContentView(scroll);
    }
    @Override protected void onPause(){
        super.onPause();
        prefs.edit().putString("draft",text.getText().toString()).putString("app",url.getText().toString()).apply();
    }
}