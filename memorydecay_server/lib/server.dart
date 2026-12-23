import 'dart:io';

import 'package:serverpod/serverpod.dart';

import 'src/generated/serverpod.dart' as generated;

/// Starts Serverpod and serves the MemoryDecay web app.
///
/// All the study logic runs in the visitor's browser. The server's only job is
/// to hand out the HTML, CSS, JavaScript and font files in `web/app`, so there
/// are no endpoints and there is no database.
Future<void> run(List<String> args) async {
  final pod = generated.Serverpod(args);
  final app = Directory('web/app');

  pod.webServer.addRoute(
    StaticRoute.file(
      File('${app.path}/index.html'),
      cacheControlFactory: _cacheOnEdge,
    ),
    '/',
  );
  pod.webServer.addRoute(
    StaticRoute.directory(app, cacheControlFactory: _cacheOnEdge),
    '/',
  );

  await pod.start();
}

/// Browsers check for a newer version on every visit (max-age 0), while the
/// Serverpod Cloud CDN keeps a copy for a day (s-maxage). Every deploy clears
/// the CDN, and cached files stay available while the server is asleep.
CacheControlHeader _cacheOnEdge(Request request, FileInfo fileInfo) =>
    CacheControlHeader(publicCache: true, maxAge: 0, sMaxAge: 86400);
