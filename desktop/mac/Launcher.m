#import <Cocoa/Cocoa.h>

@interface Desk : NSObject<NSApplicationDelegate, NSWindowDelegate>
@property NSWindow *window;
@property NSTextField *status, *home, *mobile, *hint;
@property NSButton *launch, *folder, *quit;
@property NSURL *saves, *url;
@property NSTask *task;
@property NSPipe *input;
@property BOOL stopping, failed, ready;
@end

@implementation Desk

static NSColor *color(unsigned rgb) {
    return [NSColor colorWithSRGBRed:(rgb>>16)/255. green:((rgb>>8)&255)/255. blue:(rgb&255)/255. alpha:1];
}

- (NSTextField *)label:(NSString *)title rect:(NSRect)rect size:(CGFloat)size tint:(unsigned)tint {
    NSTextField *label = [NSTextField labelWithString:title];
    label.frame = rect;
    label.font = [NSFont systemFontOfSize:size weight:NSFontWeightMedium];
    label.textColor = color(tint);
    [self.window.contentView addSubview:label];
    return label;
}

- (NSButton *)button:(NSString *)title at:(CGFloat)x width:(CGFloat)width action:(SEL)selector {
    NSButton *b = [NSButton buttonWithTitle:title target:self action:selector];
    b.bezelStyle = NSBezelStyleRounded;
    b.controlSize = NSControlSizeLarge;
    b.frame = NSMakeRect(x,16,width,44);
    [self.window.contentView addSubview:b];
    return b;
}

- (void)buildWindow {
    NSString *appName = NSBundle.mainBundle.infoDictionary[@"CFBundleDisplayName"];
    NSMenu *main = [NSMenu new];
    NSMenu *menu = [NSMenu new];
    [menu addItemWithTitle:@"打开主持台" action:@selector(openDesk:) keyEquivalent:@"o"].target = self;
    [menu addItemWithTitle:@"最小化" action:@selector(performMiniaturize:) keyEquivalent:@"m"];
    [menu addItem:[NSMenuItem separatorItem]];
    [menu addItemWithTitle:[@"退出" stringByAppendingString:appName] action:@selector(terminate:) keyEquivalent:@"q"];
    [main addItemWithTitle:@"" action:nil keyEquivalent:@""].submenu = menu;
    NSApp.mainMenu = main;

    self.window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0,0,470,285)
       styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskMiniaturizable|NSWindowStyleMaskFullSizeContentView
       backing:NSBackingStoreBuffered defer:NO];
    self.window.delegate = self;
    self.window.title = appName;
    self.window.titleVisibility = NSWindowTitleHidden;
    self.window.titlebarAppearsTransparent = YES;
    self.window.backgroundColor = color(0x0e1b2e);
    self.window.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    self.window.movableByWindowBackground = YES;
    self.window.releasedWhenClosed = NO;
    NSImageView *logo = [NSImageView imageViewWithImage:NSApp.applicationIconImage];
    logo.frame = NSMakeRect(21,195,60,60);
    [self.window.contentView addSubview:logo];
    [self label:appName rect:NSMakeRect(90,222,211,30) size:22 tint:0xfff8ed].font =
        [NSFont systemFontOfSize:22 weight:NSFontWeightBold];
    [self label:@"电脑选游戏 · 手机扫码加入" rect:NSMakeRect(91,199,214,21) size:13 tint:0xafc3da];
    self.status = [self label:@"启动中…" rect:NSMakeRect(309,211,131,28) size:14 tint:0xffad70];
    self.status.alignment = NSTextAlignmentRight;
    [self label:@"电脑主持" rect:NSMakeRect(30,149,80,24) size:14 tint:0xacc2dd];
    [self label:@"手机加入" rect:NSMakeRect(30,116,80,24) size:14 tint:0xacc2dd];
    self.home = [self label:@"正在读取存档…" rect:NSMakeRect(116,149,334,24) size:14 tint:0xffffff];
    self.mobile = [self label:@"" rect:NSMakeRect(116,116,334,24) size:14 tint:0xffffff];
    for (NSTextField *field in @[self.home,self.mobile]) {
        field.font = [NSFont monospacedSystemFontOfSize:14 weight:NSFontWeightRegular];
        field.selectable = YES;
    }
    self.hint = [self label:@"请稍候，启动后会自动打开浏览器。" rect:NSMakeRect(30,76,420,24) size:13 tint:0xa8bfd8];
    self.launch = [self button:@"打开主持台" at:23 width:152 action:@selector(openDesk:)];
    self.folder = [self button:@"查看存档" at:179 width:128 action:@selector(showSaves:)];
    self.quit = [self button:@"保存并退出" at:311 width:136 action:@selector(quit:)];
    self.launch.bezelColor = color(0xd95227);
    self.launch.keyEquivalent = @"\r";
    self.launch.enabled = self.folder.enabled = NO;
    [self.window center];
    [self.window makeKeyAndOrderFront:nil];
}

- (void)openDesk:(id)sender {
    if (self.ready && !self.stopping && ![NSWorkspace.sharedWorkspace openURL:self.url])
        self.hint.stringValue = @"未能打开浏览器，请复制上方电脑地址到浏览器。";
}

- (void)showSaves:(id)sender {
    if (self.ready && !self.stopping) [NSWorkspace.sharedWorkspace openURL:self.saves];
}

- (void)openAutomatically {
    if (![NSProcessInfo.processInfo.environment[@"FLOOR_NO_OPEN"] isEqual:@"1"]) [self openDesk:nil];
}

- (BOOL)applicationShouldHandleReopen:(NSApplication *)app hasVisibleWindows:(BOOL)flag {
    [self.window deminiaturize:nil];
    [self.window makeKeyAndOrderFront:nil];
    [self openAutomatically];
    return NO;
}

- (void)fail:(NSString *)message {
    if (self.failed || self.stopping) return;
    self.failed = YES;
    self.ready = NO;
    NSAlert *alert = [NSAlert new];
    alert.messageText = @"主持台已停止";
    alert.informativeText = message;
    [alert addButtonWithTitle:@"关闭"];
    [alert runModal];
    [NSApp terminate:nil];
}

- (void)receive:(NSDictionary *)result {
    if (self.stopping || self.failed) return;
    NSString *url = result[@"url"], *lan = result[@"lan"];
    if (![result[@"status"] isEqual:@"ready"] || ![@[@"http://127.0.0.1:8080/",@"http://127.0.0.1:8088/",@"http://127.0.0.1:5173/"] containsObject:url]) {
        [self fail:result[@"message"] ?: @"请确认已完整解压应用，并检查存档权限和网络设置。"];
        return;
    }
    self.ready = YES;
    self.url = [NSURL URLWithString:url];
    self.status.stringValue = @"●  运行中";
    self.status.textColor = color(0x72dec1);
    self.home.stringValue = url;
    self.mobile.stringValue = lan.length ? lan : @"尚未连接局域网";
    self.hint.stringValue = lan.length ? @"扫码加入或用房间号进入大屏。游戏时请保留此窗口。" :
        @"当前仅本机可用，联网后重新启动即可联机。";
    self.launch.enabled = self.folder.enabled = YES;
    [self.window makeFirstResponder:self.launch];
    [self openAutomatically];
}

- (void)applicationDidFinishLaunching:(NSNotification *)note {
    [self buildWindow];
    NSDictionary *env = NSProcessInfo.processInfo.environment;
    NSURL *support = [NSFileManager.defaultManager URLsForDirectory:NSApplicationSupportDirectory inDomains:NSUserDomainMask].firstObject;
    self.saves = env[@"FLOOR_DATA_DIR"] ? [NSURL fileURLWithPath:env[@"FLOOR_DATA_DIR"]] :
        [support URLByAppendingPathComponent:@"EscapeHunt/saves" isDirectory:YES];

    NSBundle *bundle = NSBundle.mainBundle;
    NSURL *game = [bundle.resourceURL URLByAppendingPathComponent:@"game" isDirectory:YES];
    NSTask *task = self.task = [NSTask new];
    task.executableURL = [bundle.executableURL.URLByDeletingLastPathComponent URLByAppendingPathComponent:@"node"];
    task.currentDirectoryURL = game;
    task.arguments = @[@"--no-warnings", [game URLByAppendingPathComponent:@"desktop/boot.cjs"].path];
    task.environment = @{@"FLOOR_DATA_DIR":self.saves.path, @"HOME":NSHomeDirectory(), @"TMPDIR":NSTemporaryDirectory()};
    self.input = [NSPipe pipe];
    NSPipe *output = [NSPipe pipe];
    task.standardInput = self.input;
    task.standardOutput = output;
    task.standardError = NSFileHandle.fileHandleWithNullDevice;
    if (![task launchAndReturnError:nil]) {
        [self fail:@"无法启动随应用提供的运行环境，请完整解压后重试。"];
        return;
    }

    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0), ^{
        NSMutableData *line = [NSMutableData data];
        while (line.length < 16384) {
            NSData *chunk = output.fileHandleForReading.availableData;
            if (!chunk.length) break;
            [line appendData:chunk];
            if (memchr(chunk.bytes, '\n', chunk.length)) break;
        }
        id data = line.length ? [NSJSONSerialization JSONObjectWithData:line options:0 error:nil] : nil;
        dispatch_async(dispatch_get_main_queue(), ^{
            [self receive:[data isKindOfClass:NSDictionary.class] ? data : nil];
        });
        [task waitUntilExit];
        dispatch_async(dispatch_get_main_queue(), ^{
            if (self.stopping) [NSApp replyToApplicationShouldTerminate:YES];
            else [self fail:@"主持台意外停止。请重新打开应用，继续原房间。"];
        });
    });
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,30*NSEC_PER_SEC),dispatch_get_main_queue(),^{
        if (!self.ready) [self fail:@"启动超时，请检查存档目录权限和系统提示。"];
    });
}

- (void)quit:(id)sender { [NSApp terminate:nil]; }
- (BOOL)windowShouldClose:(NSWindow *)sender { [self quit:nil]; return NO; }

- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)sender {
    if (self.stopping) return NSTerminateLater;
    if (!self.task.running) return NSTerminateNow;
    if (self.ready) {
        NSAlert *alert = [NSAlert new];
        alert.messageText = @"保存并退出主持台？";
        alert.informativeText = @"所有玩家将断开连接，重新启动后可继续对局。";
        [alert addButtonWithTitle:@"继续游戏"];
        [alert addButtonWithTitle:@"保存并退出"];
        if ([alert runModal] != NSAlertSecondButtonReturn) return NSTerminateCancel;
    }
    self.stopping = YES;
    self.status.stringValue = @"保存中…";
    self.launch.enabled = self.folder.enabled = self.quit.enabled = NO;
    [self.input.fileHandleForWriting closeFile];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,10*NSEC_PER_SEC),dispatch_get_main_queue(),^{
        if (self.task.running) [self.task terminate];
        [NSApp replyToApplicationShouldTerminate:YES];
    });
    return NSTerminateLater;
}
@end

int main(void) {
    @autoreleasepool {
        NSApplication *app = [NSApplication sharedApplication];
        __attribute__((objc_precise_lifetime)) Desk *delegate = [Desk new];
        app.delegate = delegate;
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        [app run];
    }
    return 0;
}
