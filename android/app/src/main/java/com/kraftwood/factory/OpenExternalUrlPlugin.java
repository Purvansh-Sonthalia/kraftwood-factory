package com.kraftwood.factory;

import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Opens a URL in the default external app (e.g. full Chrome) instead of Custom Tabs.
 * Needed for APK downloads: Custom Tabs often leaves downloads stuck at 100% without install.
 */
@CapacitorPlugin(name = "OpenExternalUrl")
public class OpenExternalUrlPlugin extends Plugin {

  @PluginMethod
  public void open(PluginCall call) {
    String url = call.getString("url");
    if (url == null || url.isEmpty()) {
      call.reject("Missing url");
      return;
    }
    try {
      Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
      getActivity().startActivity(intent);
      call.resolve();
    } catch (Exception e) {
      call.reject("Could not open URL", e);
    }
  }
}
