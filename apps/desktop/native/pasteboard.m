// The parts of NSPasteboard that Electron does not offer. See docs/CLIPBOARD_HISTORY.md.
// Every function takes the name of a pasteboard, or null for the system clipboard.
#import <AppKit/AppKit.h>
#include <node_api.h>

static NSString *ToString(napi_env env, napi_value value) {
  size_t length = 0;
  if (napi_get_value_string_utf16(env, value, NULL, 0, &length) != napi_ok) return nil;
  NSMutableData *buffer = [NSMutableData dataWithLength:(length + 1) * sizeof(unichar)];
  napi_get_value_string_utf16(env, value, buffer.mutableBytes, length + 1, &length);
  return [NSString stringWithCharacters:buffer.bytes length:length];
}

// UTF-16 on both sides, so that no character is changed on the way.
static napi_value FromString(napi_env env, NSString *string) {
  napi_value result = NULL;
  NSMutableData *buffer = [NSMutableData dataWithLength:string.length * sizeof(unichar)];
  [string getCharacters:buffer.mutableBytes range:NSMakeRange(0, string.length)];
  napi_create_string_utf16(env, buffer.bytes, string.length, &result);
  return result;
}

static NSPasteboard *Pasteboard(napi_env env, napi_callback_info info) {
  size_t count = 1;
  napi_value argument = NULL;
  napi_get_cb_info(env, info, &count, &argument, NULL, NULL);
  NSString *name = count > 0 ? ToString(env, argument) : nil;
  return name ? [NSPasteboard pasteboardWithName:name] : NSPasteboard.generalPasteboard;
}

static napi_value ChangeCount(napi_env env, napi_callback_info info) {
  @autoreleasepool {
    napi_value result = NULL;
    napi_create_int64(env, Pasteboard(env, info).changeCount, &result);
    return result;
  }
}

// Whether the contents can be read without macOS asking the user.
static napi_value CanReadSilently(napi_env env, napi_callback_info info) {
  @autoreleasepool {
    bool allowed = true;
    if (@available(macOS 15.4, *)) {
      allowed = Pasteboard(env, info).accessBehavior == NSPasteboardAccessBehaviorAlwaysAllow;
    }
    napi_value result = NULL;
    napi_get_boolean(env, allowed, &result);
    return result;
  }
}

static napi_value Types(napi_env env, napi_callback_info info) {
  @autoreleasepool {
    napi_value result = NULL;
    napi_create_array(env, &result);
    uint32_t index = 0;
    for (NSPasteboardType type in Pasteboard(env, info).types) {
      napi_set_element(env, result, index++, FromString(env, type));
    }
    return result;
  }
}

static napi_value ReadText(napi_env env, napi_callback_info info) {
  @autoreleasepool {
    NSString *text = [Pasteboard(env, info) stringForType:NSPasteboardTypeString];
    if (text) return FromString(env, text);
    napi_value result = NULL;
    napi_get_null(env, &result);
    return result;
  }
}

NAPI_MODULE_INIT() {
  const struct {
    const char *name;
    napi_callback callback;
  } functions[] = {
      {"changeCount", ChangeCount},
      {"canReadSilently", CanReadSilently},
      {"types", Types},
      {"readText", ReadText},
  };
  for (size_t i = 0; i < sizeof(functions) / sizeof(functions[0]); i++) {
    napi_value function = NULL;
    napi_create_function(env, functions[i].name, NAPI_AUTO_LENGTH, functions[i].callback, NULL, &function);
    napi_set_named_property(env, exports, functions[i].name, function);
  }
  return exports;
}
