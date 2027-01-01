// Liquid Glass behind a part of a window. Electron has no API for it. See "Glass" in docs/DESIGN.md.
#import <AppKit/AppKit.h>
#include <node_api.h>

static NSString *const kIdentifier = @"glass";

static double Number(napi_env env, napi_value value) {
  double result = 0;
  napi_get_value_double(env, value, &result);
  return result;
}

// setGlass(handle, x, y, width, height): places a capsule of glass under the page, in points from the top left.
// Returns whether this version of macOS has Liquid Glass.
static napi_value SetGlass(napi_env env, napi_callback_info info) {
  @autoreleasepool {
    size_t count = 5;
    napi_value arguments[5];
    napi_get_cb_info(env, info, &count, arguments, NULL, NULL);
    bool supported = false;
    void *data = NULL;
    size_t length = 0;
    if (count == 5 && napi_get_buffer_info(env, arguments[0], &data, &length) == napi_ok &&
        length == sizeof(void *)) {
      // Electron's window handle is a pointer to its content view.
      NSView *content = (__bridge NSView *)*(void **)data;
      if (@available(macOS 26.0, *)) {
        supported = true;
        NSGlassEffectView *glass = nil;
        for (NSView *view in content.subviews) {
          if ([view.identifier isEqualToString:kIdentifier]) glass = (NSGlassEffectView *)view;
        }
        if (!glass) {
          glass = [[NSGlassEffectView alloc] initWithFrame:NSZeroRect];
          glass.identifier = kIdentifier;
          glass.style = NSGlassEffectViewStyleRegular;
          [content addSubview:glass positioned:NSWindowBelow relativeTo:nil];
        }
        double height = Number(env, arguments[4]);
        double top = Number(env, arguments[2]);
        glass.cornerRadius = height / 2;
        glass.frame = NSMakeRect(Number(env, arguments[1]),
                                 content.isFlipped ? top : content.bounds.size.height - top - height,
                                 Number(env, arguments[3]), height);
      }
    }
    napi_value result = NULL;
    napi_get_boolean(env, supported, &result);
    return result;
  }
}

NAPI_MODULE_INIT() {
  napi_value function = NULL;
  napi_create_function(env, "setGlass", NAPI_AUTO_LENGTH, SetGlass, NULL, &function);
  napi_set_named_property(env, exports, "setGlass", function);
  return exports;
}
